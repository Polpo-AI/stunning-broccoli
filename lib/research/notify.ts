import { otherTextId, questions, type Answers, type Audience, type Texts } from './questions';

/** Survey answers sent to the team mailbox after a new response is saved. Never contact details. */
export type ResearchNotification = {
  responseId: string;
  audience: Audience;
  surveyVersion: string;
  answers: Answers;
  texts: Texts | null;
  detail: string | null;
  privacyVersion: string;
  acquiredAt: Date;
};
export type ResearchNotifier = (notification: ResearchNotification) => void;
export type ResearchMailConfig = { enabled: boolean; resendKey: string; from: string; to: string };

export const RESEARCH_NOTIFY_TO = 'info@polpo-ai.com';
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function readResearchMailConfig(env: Record<string, string | undefined> = process.env): ResearchMailConfig {
  const resendKey = env.POLPO_RESEND_API_KEY || env.RESEND_API_KEY || '';
  const from = env.POLPO_RESEND_FROM || '';
  return { enabled: resendKey.length >= 12 && EMAIL.test(from), resendKey, from, to: RESEARCH_NOTIFY_TO };
}

const romeTime = (date: Date) => new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' }).format(date);
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();

/** Plain-text body: each visible question with the labels chosen, free texts under the matching question. */
export function researchNotificationText(n: ResearchNotification): string {
  const texts = n.texts ?? {};
  const used = new Set<string>();
  const lines: string[] = [];
  for (const question of questions(n.audience, n.answers)) {
    const block: string[] = [];
    for (const field of question.fields) {
      const values = n.answers[field.id];
      if (!values?.length) continue;
      const labels = values.map(value => field.options.find(option => option.value === value)?.label ?? value);
      block.push(`${field.label ? `${oneLine(field.label)}: ` : ''}${labels.join('; ')}`);
      const other = texts[otherTextId(field.id)];
      if (other) { used.add(otherTextId(field.id)); block.push(`Altro (testo): ${oneLine(other)}`); }
    }
    for (const text of question.texts ?? []) {
      const value = texts[text.id];
      if (value) { used.add(text.id); block.push(`${oneLine(text.label)}: ${oneLine(value)}`); }
    }
    if (block.length) lines.push(`${question.number}. ${oneLine(question.title)}`, ...block.map(line => `   ${line}`), '');
  }
  const leftovers = Object.entries(texts).filter(([key]) => !used.has(key));
  if (leftovers.length) lines.push('Altri testi', ...leftovers.map(([key, value]) => `   ${key}: ${oneLine(value)}`), '');
  if (n.detail) lines.push('Dettaglio', `   ${oneLine(n.detail)}`, '');
  return [
    `Nuova risposta alla survey ${n.audience === 'giocatori' ? 'giocatori' : 'circoli'} (${n.surveyVersion}).`,
    `Ricevuta: ${romeTime(n.acquiredAt)} · Riferimento: ${n.responseId.slice(0, 8)}`,
    '',
    ...lines,
    'Questa email non contiene recapiti: chi chiede il ricontatto lo fa in un passaggio separato, non collegato alle risposte.',
    `Informativa ${n.privacyVersion}: risposte e questa notifica vanno cancellate entro 90 giorni dalla ricezione.`,
  ].join('\n');
}

/** Best-effort delivery: a failure never touches the saved response and never logs its content. */
export async function sendResearchNotification(config: ResearchMailConfig, n: ResearchNotification, fetcher: typeof fetch = fetch): Promise<boolean> {
  if (!config.enabled) return false;
  try {
    const response = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.resendKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `polpo-research-${n.responseId}` },
      body: JSON.stringify({
        from: config.from, to: [config.to],
        subject: `Survey ${n.audience} · nuova risposta · ${n.responseId.slice(0, 8)}`,
        text: researchNotificationText(n),
      }),
      signal: AbortSignal.timeout(5000), cache: 'no-store',
    });
    if (!response.ok) console.warn('research_notification_failed', response.status);
    return response.ok;
  } catch {
    console.warn('research_notification_failed', 'network');
    return false;
  }
}
