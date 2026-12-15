import { createHmac } from 'node:crypto';
import { otherTextId, questions, type Answers, type Audience, type Texts } from './questions';

/** Survey answers sent to the team mailbox after a new response is saved. Never contact details. */
export type ResearchNotification = {
  /** Mailbox reference, derived from the withdrawal code's hash: lets a later revocation find this email. */
  reference: string;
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

/** Same value at submission (from the idempotency hash) and at withdrawal (from the code): no database link needed. */
export const researchMailReference = (hmacKey: string, idempotencyHash: string) => createHmac('sha256', hmacKey).update(`mail:${idempotencyHash}`).digest('hex').slice(0, 16);
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;

export function readResearchMailConfig(env: Record<string, string | undefined> = process.env): ResearchMailConfig {
  const resendKey = env.POLPO_RESEND_API_KEY || env.RESEND_API_KEY || '';
  const from = env.POLPO_RESEND_FROM || '';
  return { enabled: resendKey.length >= 12 && EMAIL.test(from), resendKey, from, to: RESEARCH_NOTIFY_TO };
}

const romeTime = (date: Date) => new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', dateStyle: 'short', timeStyle: 'short' }).format(date);
const oneLine = (value: string) => value.replace(/\s+/g, ' ').trim();

type Row = { number: string; title: string; lines: string[] };

/** Each visible question with the labels chosen; free texts under the matching question, leftovers at the end. */
function researchRows(n: ResearchNotification): Row[] {
  const texts = n.texts ?? {};
  const used = new Set<string>();
  const rows: Row[] = [];
  for (const question of questions(n.audience, n.answers)) {
    const lines: string[] = [];
    for (const field of question.fields) {
      const values = n.answers[field.id];
      if (!values?.length) continue;
      const labels = values.map(value => field.options.find(option => option.value === value)?.label ?? value);
      const label = field.label && question.fields.length > 1 ? oneLine(field.label) : '';
      lines.push(`${label ? `${label}${/[?:]$/.test(label) ? ' ' : ': '}` : ''}${labels.join('; ')}`);
      const other = texts[otherTextId(field.id)];
      if (other) { used.add(otherTextId(field.id)); lines.push(`Altro (testo): ${oneLine(other)}`); }
    }
    for (const text of question.texts ?? []) {
      const value = texts[text.id];
      if (value) { used.add(text.id); lines.push(`${oneLine(text.label)}: ${oneLine(value)}`); }
    }
    if (lines.length) rows.push({ number: question.number, title: oneLine(question.title), lines });
  }
  const leftovers = Object.entries(texts).filter(([key]) => !used.has(key));
  if (leftovers.length) rows.push({ number: '', title: 'Altri testi', lines: leftovers.map(([key, value]) => `${key}: ${oneLine(value)}`) });
  if (n.detail) rows.push({ number: '', title: 'Dettaglio', lines: [oneLine(n.detail)] });
  return rows;
}

const audienceName = (n: ResearchNotification) => n.audience === 'giocatori' ? 'giocatori' : 'circoli';
const FOOTER = [
  'Questa email non contiene recapiti: chi chiede il ricontatto lo fa in un passaggio separato, non collegato alle risposte.',
  'Le risposte si conservano 12 mesi: cancella questa notifica entro 12 mesi dalla ricezione.',
];

/** Plain-text body (fallback for clients without HTML). */
export function researchNotificationText(n: ResearchNotification): string {
  return [
    `Nuova risposta alla survey ${audienceName(n)} (${n.surveyVersion}).`,
    `Ricevuta: ${romeTime(n.acquiredAt)} · Riferimento: ${n.reference}`,
    '',
    ...researchRows(n).flatMap(row => [`${row.number ? `${row.number}. ` : ''}${row.title}`, ...row.lines.map(line => `   ${line}`), '']),
    FOOTER[0],
    `Informativa ${n.privacyVersion}: ${FOOTER[1].charAt(0).toLowerCase()}${FOOTER[1].slice(1)}`,
  ].join('\n');
}

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

/** HTML body: one table row per question, every participant-provided string escaped. */
export function researchNotificationHtml(n: ResearchNotification): string {
  const cell = 'padding:8px 10px;border-bottom:1px solid #e5e7eb;vertical-align:top;font-size:14px;line-height:1.4';
  const rows = researchRows(n).map((row, index) => `<tr style="background:${index % 2 ? '#f9fafb' : '#ffffff'}"><td style="${cell};color:#6b7280;width:28px">${escapeHtml(row.number)}</td><td style="${cell};color:#374151;width:45%">${escapeHtml(row.title)}</td><td style="${cell};color:#111827;font-weight:600">${row.lines.map(escapeHtml).join('<br>')}</td></tr>`).join('');
  return `<!doctype html><html lang="it"><body style="margin:0;padding:16px;background:#f3f4f6;font-family:Arial,Helvetica,sans-serif">`
    + `<div style="max-width:720px;margin:0 auto;background:#ffffff;border-radius:8px;padding:20px">`
    + `<h2 style="margin:0 0 4px;font-size:18px;color:#111827">Nuova risposta · survey ${audienceName(n)}</h2>`
    + `<p style="margin:0 0 16px;font-size:13px;color:#6b7280">${escapeHtml(romeTime(n.acquiredAt))} · versione ${escapeHtml(n.surveyVersion)} · riferimento ${escapeHtml(n.reference)}</p>`
    + `<table role="presentation" cellspacing="0" cellpadding="0" style="width:100%;border-collapse:collapse">${rows}</table>`
    + `<p style="margin:16px 0 0;font-size:12px;color:#6b7280">${FOOTER.map(escapeHtml).join('<br>')} Informativa ${escapeHtml(n.privacyVersion)}.</p>`
    + `</div></body></html>`;
}

async function deliver(config: ResearchMailConfig, idempotencyKey: string, subject: string, text: string, fetcher: typeof fetch, html?: string): Promise<boolean> {
  try {
    const response = await fetcher('https://api.resend.com/emails', {
      method: 'POST',
      headers: { Authorization: `Bearer ${config.resendKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({ from: config.from, to: [config.to], subject, text, ...(html ? { html } : {}) }),
      signal: AbortSignal.timeout(5000), cache: 'no-store',
    });
    if (!response.ok) console.warn('research_notification_failed', response.status);
    return response.ok;
  } catch {
    console.warn('research_notification_failed', 'network');
    return false;
  }
}

/** Revocation: asks the team to delete the matching notification, found by the reference derived from the code. */
export async function sendResearchWithdrawalNotice(config: ResearchMailConfig, reference: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  return deliver(config, `polpo-research-withdraw-${reference}-${new Date().toISOString().slice(0, 10)}`, `Survey · revoca · cancella la notifica ${reference}`, [
    `Un partecipante ha revocato il consenso alle risposte della survey.`,
    '',
    `Cancella da questa casella (anche dal cestino) l'email "nuova risposta" con riferimento ${reference}, se presente.`,
    'Se nessuna email ha questo riferimento, il codice non corrispondeva a una risposta notificata: non serve altro.',
  ].join('\n'), fetcher);
}

/** Best-effort delivery: a failure never touches the saved response and never logs its content. */
export const RESEARCH_NOTIFY_DAILY_CAP = 40;
/**
 * `allowed` checks the global daily cap in the database (research_notification_allowed): an automated sender cannot
 * flood the mailbox or the Resend quota shared with /contatti. Over the cap, or if the check fails, nothing is sent.
 */
export async function sendResearchNotification(config: ResearchMailConfig, n: ResearchNotification, allowed: () => Promise<boolean>, fetcher: typeof fetch = fetch): Promise<boolean> {
  if (!config.enabled) return false;
  try { if (!(await allowed())) { console.warn('research_notification_capped'); return false; } } catch { console.warn('research_notification_cap_unavailable'); return false; }
  return deliver(config, `polpo-research-${n.reference}`, `Survey ${n.audience} · nuova risposta · ${n.reference}`, researchNotificationText(n), fetcher, researchNotificationHtml(n));
}
