import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';
import { ageBandOf, surveyVersion, validAnswerSet, type Answers, type Audience, type Texts } from './questions';
import { collectionEnabled, type ResearchConfig } from './server-config';
import { BEAUTY_PRIVACY_VERSION, RESEARCH_PRIVACY_VERSION, privacyVersion } from './privacy';
import { researchMailReference, type ResearchMailConfig, type ResearchNotifier } from './notify';
import { inviteCode } from './invite';

type Receipt = { code: 'accepted' | 'duplicate' | 'conflict' | 'rate_limited'; response_id?: string };
type ContactReceipt = { code: 'accepted' | 'duplicate' | 'conflict' | 'rate_limited'; contact_id?: string };
export type ResearchStore = {
  response(input: { audience: Audience; survey_version: string; answers: Answers; answer_texts: Texts | null; priority_detail: string | null; idempotency_hash: string; payload_hash: string; ip_hash: string; age_band: '14_17' | '18_plus' | 'not_collected'; privacy_version: string }): Promise<Receipt>;
  contact(input: { email: string | null; phone: string | null; contact_name: string | null; club_name?: string; preferred_time?: string | null; invite_code?: string | null; research_contact: boolean; marketing_opt_in: boolean; privacy_version: string; idempotency_hash: string; payload_hash: string; ip_hash: string; age_band: '14_17' | '18_plus' }): Promise<ContactReceipt>;
  /** team#195: segna che il circolo con questo codice ha compilato. Mai legato alla risposta. */
  invite?(code: string, audience: Audience): Promise<void>;
};

const headers = { 'Cache-Control': 'no-store', 'Content-Type': 'application/json; charset=utf-8', 'X-Content-Type-Options': 'nosniff' };
const reply = (status: number, body: object, extra: Record<string, string> = {}) => new Response(JSON.stringify(body), { status, headers: { ...headers, ...extra } });
const hash = (secret: string, value: string) => createHmac('sha256', secret).update(value).digest('hex');
const PHONE_SEPARATORS = /[\s.\-()]/g;
const PHONE = /^\+?\d{6,15}$/;
const CONTROL = /[\u0000-\u001F\u007F]/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

async function readJson(request: Request, maxBytes: number): Promise<unknown> {
  if (!request.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new Error('content_type');
  const stated = Number(request.headers.get('content-length') || 0);
  if (stated > maxBytes) throw new Error('too_large');
  const reader = request.body?.getReader();
  if (!reader) throw new Error('invalid_body');
  const chunks: Uint8Array[] = [];
  let length = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    length += value.length;
    if (length > maxBytes) { await reader.cancel(); throw new Error('too_large'); }
    chunks.push(value);
  }
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown; } catch { throw new Error('invalid_json'); }
}

function allowedOrigin(request: Request, config: ResearchConfig) {
  const origin = request.headers.get('origin');
  return !!origin && config.origins.includes(origin);
}

function ipHash(request: Request, config: ResearchConfig, purpose: string) {
  // Vercel overwrites x-forwarded-for at the trusted edge. Only the HMAC enters the abuse table.
  const candidate = (request.headers.get('x-forwarded-for') || '').split(',')[0].trim();
  const ip = isIP(candidate) ? candidate : 'unknown';
  const window = Math.floor(Date.now() / (15 * 60 * 1000));
  return hash(config.hmacKey, `${purpose}:${window}:${ip}`);
}

function validObject(value: unknown, keys: string[], required: string[] = keys): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value) &&
    Object.keys(value).every(key => keys.includes(key)) && required.every(key => Object.hasOwn(value, key));
}

export function createResearchIntake(config: ResearchConfig, store: ResearchStore, notify?: ResearchNotifier) {
  return {
    async response(request: Request) {
      if (!config.enabled) return reply(503, { code: 'not_available', message: 'La raccolta non è disponibile.' });
      if (!allowedOrigin(request, config)) return reply(403, { code: 'origin_not_allowed' });
      let body: unknown;
      try { body = await readJson(request, 16 * 1024); } catch (error) {
        const reason = (error as Error).message;
        return reply(reason === 'too_large' ? 413 : 400, { code: 'invalid_request' });
      }
      const keys = ['audience', 'surveyVersion', 'answers', 'texts', 'ageConfirmed', 'ageBand', 'consentAccepted', 'privacyVersion', 'detail', 'idempotencyKey', 'website', 'inviteCode'];
      const required = keys.filter(key => !['detail', 'texts', 'ageBand', 'ageConfirmed', 'inviteCode'].includes(key));
      const fields = (body ?? {}) as Record<string, unknown>;
      const audienceOk = validObject(body, keys, required) && ['giocatori', 'circoli', 'beauty'].includes(String(fields.audience));
      if (audienceOk && !collectionEnabled(config, fields.audience as Audience)) return reply(503, { code: 'not_available', message: 'La raccolta non è disponibile.' });
      const privacy = privacyVersion(fields.audience as Audience);
      const version = audienceOk ? surveyVersion(fields.audience as Audience) : '';
      if (audienceOk && fields.surveyVersion !== version) {
        return reply(422, { code: 'survey_version_outdated', message: 'Il questionario è stato aggiornato. Ricarica la pagina e ricompila la ricerca prima di inviare.' });
      }
      if (!audienceOk || !validObject(body, keys, required) || typeof body.idempotencyKey !== 'string' || !UUID.test(body.idempotencyKey) ||
          body.consentAccepted !== true || body.privacyVersion !== privacy || body.website !== '' || (body.detail !== undefined && typeof body.detail !== 'string') ||
          !validAnswerSet(body.audience as Audience, body.answers, body.detail, body.texts) ||
          (body.audience === 'giocatori' && (body.ageConfirmed !== true || !['14_17', '18_plus'].includes(String(body.ageBand)) || body.ageBand !== ageBandOf(body.answers as Answers))) ||
          (body.audience !== 'giocatori' && (Object.hasOwn(body, 'ageBand') || Object.hasOwn(body, 'ageConfirmed'))) ||
          (Object.hasOwn(body, 'inviteCode') && (body.audience === 'giocatori' || !inviteCode(body.inviteCode)))) {
        return reply(422, { code: 'invalid_fields', message: 'Controlla le risposte e conferma il consenso prima di inviare.' });
      }
      const detail = typeof body.detail === 'string' && body.detail.trim() ? body.detail.trim() : null;
      const texts = body.texts && Object.keys(body.texts as Texts).length ? body.texts as Texts : null;
      const responseAgeBand: '14_17' | '18_plus' | 'not_collected' = body.audience !== 'giocatori' ? 'not_collected' : body.ageBand as '14_17' | '18_plus';
      const record = {
        audience: body.audience as Audience,
        survey_version: version,
        answers: body.answers as Answers,
        answer_texts: texts,
        priority_detail: detail,
        idempotency_hash: hash(config.hmacKey, `response:${body.idempotencyKey.toLowerCase()}`),
        payload_hash: hash(config.hmacKey, JSON.stringify({ audience: body.audience, version, ageBand: responseAgeBand, privacyVersion: privacy, answers: body.answers, texts, detail })),
        ip_hash: ipHash(request, config, 'response'), age_band: responseAgeBand, privacy_version: privacy,
      };
      try {
        const saved = await store.response(record);
        if (saved.code === 'rate_limited') return reply(429, { code: 'rate_limited', message: 'Hai effettuato diversi tentativi. Riprova più tardi.' }, { 'Retry-After': '900' });
        if (saved.code === 'conflict') return reply(409, { code: 'idempotency_conflict', message: 'La risposta è cambiata. Riprova l’invio.' });
        if (!['accepted', 'duplicate'].includes(saved.code) || !saved.response_id) throw new Error('storage');
        // Codice invito: solo «compilato», fuori dalla risposta e dalla notifica. Se non si salva, la risposta resta valida.
        // Solo per risposte nuove: un duplicato (stessa chiave) non può marcare altri codici (review Codex PR #71).
        const invite = inviteCode(body.inviteCode);
        if (saved.code === 'accepted' && invite && store.invite) { try { await store.invite(invite, record.audience); } catch {} }
        if (saved.code === 'accepted' && notify) {
          // Only new responses: a duplicate retry has already been notified. Delivery never changes the reply.
          try { notify({ reference: researchMailReference(config.hmacKey, record.idempotency_hash), audience: record.audience, surveyVersion: version, answers: record.answers, texts, detail, privacyVersion: privacy, acquiredAt: new Date() }); } catch {}
        }
        return reply(202, { status: 'saved', receipt: saved.response_id, duplicate: saved.code === 'duplicate' });
      } catch { return reply(503, { code: 'storage_unavailable', message: 'Non possiamo confermare il salvataggio. Le risposte sono ancora disponibili: riprova.' }, { 'Retry-After': '30' }); }
    },
    async contact(request: Request) {
      if (!config.enabled) return reply(503, { code: 'not_available', message: 'La raccolta non è disponibile.' });
      if (!allowedOrigin(request, config)) return reply(403, { code: 'origin_not_allowed' });
      let body: unknown;
      try { body = await readJson(request, 4 * 1024); } catch (error) {
        const reason = (error as Error).message;
        return reply(reason === 'too_large' ? 413 : 400, { code: 'invalid_request' });
      }
      const keys = ['email', 'phone', 'name', 'clubName', 'preferredTime', 'inviteCode', 'researchContact', 'marketingOptIn', 'ageConfirmed', 'ageBand', 'consentAccepted', 'privacyVersion', 'idempotencyKey', 'website'];
      const optional = ['email', 'phone', 'name', 'clubName', 'preferredTime', 'inviteCode'];
      const text = (value: unknown) => typeof value === 'string' ? value.trim() : '';
      const fields = (body ?? {}) as Record<string, unknown>;
      const emailValue = text(fields.email);
      const phoneValue = text(fields.phone);
      const nameValue = text(fields.name);
      const clubName = text(fields.clubName);
      const preferredTime = text(fields.preferredTime);
      // La versione dell'informativa dice da quale survey arriva il recapito.
      const beauty = fields.privacyVersion === BEAUTY_PRIVACY_VERSION;
      if (beauty && !collectionEnabled(config, 'beauty')) return reply(503, { code: 'not_available', message: 'La raccolta non è disponibile.' });
      const privacy = beauty ? BEAUTY_PRIVACY_VERSION : RESEARCH_PRIVACY_VERSION;
      const isClub = Object.hasOwn(fields, 'clubName');
      // team#195: circolo arrivato dal link dell'invito. Email e telefono li ha già il team (foglio Contatti): qui solo la
      // richiesta di ricontatto e, se vuole, il nome. Niente circolo, recapiti o fascia oraria.
      const invite = Object.hasOwn(fields, 'inviteCode') ? inviteCode(fields.inviteCode) : null;
      const invited = Object.hasOwn(fields, 'inviteCode');
      // Contacts of minors are not collected (survey v5): only the 18+ band can ask for a callback.
      if (!validObject(body, keys, keys.filter(key => !optional.includes(key))) || optional.some(key => fields[key] !== undefined && typeof fields[key] !== 'string') ||
          (invited && (!invite || ['email', 'phone', 'clubName', 'preferredTime'].some(key => Object.hasOwn(fields, key)))) ||
          (beauty && !invited && !isClub) || (isClub && (!clubName || clubName.length > 120 || CONTROL.test(clubName))) ||
          (Object.hasOwn(fields, 'preferredTime') && (!isClub || preferredTime.length > 80 || CONTROL.test(preferredTime))) ||
          (!invited && !emailValue && !phoneValue) || emailValue.length > 254 || (emailValue && !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(emailValue)) ||
          (phoneValue && !PHONE.test(phoneValue.replace(PHONE_SEPARATORS, ''))) || nameValue.length > 80 || CONTROL.test(nameValue) ||
          body.researchContact !== true || body.marketingOptIn !== false || body.ageConfirmed !== true || body.ageBand !== '18_plus' || body.consentAccepted !== true || body.privacyVersion !== privacy || typeof body.idempotencyKey !== 'string' ||
          !UUID.test(body.idempotencyKey) || body.website !== '') {
        return reply(422, { code: 'invalid_fields', message: 'Indica un’email o un telefono validi e conferma la richiesta di ricontatto. Il ricontatto è riservato ai maggiorenni.' });
      }
      const normalizedEmail = emailValue.toLowerCase() || null;
      const normalizedPhone = phoneValue.replace(PHONE_SEPARATORS, '') || null;
      const contactName = nameValue || null;
      const contact = {
        email: normalizedEmail,
        phone: normalizedPhone,
        contact_name: contactName,
        ...(isClub ? { club_name: clubName, preferred_time: preferredTime || null } : {}),
        ...(invite ? { invite_code: invite } : {}),
        research_contact: body.researchContact,
        marketing_opt_in: body.marketingOptIn,
        privacy_version: privacy,
        idempotency_hash: hash(config.hmacKey, `contact:${body.idempotencyKey.toLowerCase()}`),
        payload_hash: hash(config.hmacKey, JSON.stringify({ email: normalizedEmail, phone: normalizedPhone, name: contactName, ...(isClub ? { clubName, preferredTime } : {}), ...(invite ? { inviteCode: invite } : {}), researchContact: body.researchContact, marketingOptIn: body.marketingOptIn, privacyVersion: privacy, ageBand: body.ageBand })),
        ip_hash: ipHash(request, config, 'contact'), age_band: body.ageBand as '14_17' | '18_plus',
      };
      try {
        const saved = await store.contact(contact);
        if (saved.code === 'rate_limited') return reply(429, { code: 'rate_limited', message: 'Hai effettuato diversi tentativi. Riprova più tardi.' }, { 'Retry-After': '900' });
        if (saved.code === 'conflict') return reply(409, { code: 'idempotency_conflict', message: 'La richiesta è cambiata. Riprova.' });
        if (!['accepted', 'duplicate'].includes(saved.code) || !saved.contact_id) throw new Error('storage');
        return reply(202, { status: 'saved', duplicate: saved.code === 'duplicate' });
      } catch { return reply(503, { code: 'storage_unavailable', message: 'Non possiamo confermare il salvataggio del recapito. Riprova.' }, { 'Retry-After': '30' }); }
    },
  };
}

export class ResearchStoreClient implements ResearchStore {
  constructor(private readonly config: ResearchConfig, private readonly fetcher: typeof fetch = fetch) {}
  async rpc<T>(name: string, body: object): Promise<T> {
    const response = await this.fetcher(`${this.config.databaseUrl.replace(/\/$/, '')}/rest/v1/rpc/${name}`, {
      method: 'POST',
      headers: { apikey: this.config.databaseKey, Authorization: `Bearer ${this.config.databaseKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(5000),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error('storage');
    const result = await response.json() as T[] | T;
    return Array.isArray(result) ? result[0] : result;
  }
  response(input: Parameters<ResearchStore['response']>[0]) {
    return this.rpc<Receipt>('research_submit_response', {
      p_audience: input.audience, p_survey_version: input.survey_version, p_answers: input.answers, p_answer_texts: input.answer_texts,
      p_priority_detail: input.priority_detail, p_idempotency_hash: input.idempotency_hash,
      p_payload_hash: input.payload_hash, p_ip_hash: input.ip_hash, p_age_band: input.age_band, p_privacy_version: input.privacy_version,
    });
  }
  async invite(code: string, audience: Audience) {
    await this.rpc<boolean>('research_mark_invite', { p_code: code, ...(audience === 'beauty' ? { p_survey: audience } : {}) });
  }
  contact(input: Parameters<ResearchStore['contact']>[0]) {
    // Circolo invitato: richiesta di ricontatto legata al codice, senza recapiti (mai alle risposte).
    if (input.invite_code) {
      return this.rpc<ContactReceipt>('research_submit_invite_contact', {
        p_code: input.invite_code, p_contact_name: input.contact_name, p_privacy_version: input.privacy_version,
        p_idempotency_hash: input.idempotency_hash, p_payload_hash: input.payload_hash, p_ip_hash: input.ip_hash, p_age_band: input.age_band,
      });
    }
    return this.rpc<ContactReceipt>(input.club_name ? 'research_submit_club_contact' : 'research_submit_contact', {
      ...(input.club_name ? { p_club_name: input.club_name, p_preferred_time: input.preferred_time ?? null } : {}),
      p_email: input.email, p_phone: input.phone, p_contact_name: input.contact_name, p_research_contact: input.research_contact, p_marketing_opt_in: input.marketing_opt_in,
      p_privacy_version: input.privacy_version, p_idempotency_hash: input.idempotency_hash,
      p_payload_hash: input.payload_hash, p_ip_hash: input.ip_hash, p_age_band: input.age_band,
    });
  }
}


type WithdrawalMail = { config: ResearchMailConfig; send: (config: ResearchMailConfig, reference: string) => Promise<boolean> };
export async function withdrawResearch(request: Request, config: ResearchConfig, store: Pick<ResearchStoreClient, 'rpc'>, mail?: WithdrawalMail) {
  if (!config.databaseKey || !config.hmacKey) return reply(503, { code: 'not_available' });
  if (!allowedOrigin(request, config)) return reply(403, { code: 'origin_not_allowed' });
  let body: unknown;
  try { body = await readJson(request, 2048); } catch { return reply(400, { code: 'invalid_request' }); }
  if (!validObject(body, ['purpose', 'code']) || !['response', 'contact'].includes(String(body.purpose)) || typeof body.code !== 'string' || !UUID.test(body.code)) return reply(422, { code: 'invalid_fields' });
  const subjectHash = hash(config.hmacKey, `${body.purpose}:${body.code.toLowerCase()}`);
  try {
    const result = await store.rpc<{ code: string; email_notified?: boolean }>('research_withdraw', {
      p_purpose: body.purpose, p_subject_hash: subjectHash, p_ip_hash: ipHash(request, config, 'withdrawal'),
    });
    if (result.code === 'rate_limited') return reply(429, { code: 'rate_limited' }, { 'Retry-After': '900' });
    if (result.code !== 'revoked') throw new Error('storage');
    // Only codes with v3 consent evidence had their answers emailed: random codes never reach the mailbox. The reference
    // comes from the code, not from the deleted row; if the email fails the participant retries (the evidence stays).
    if (body.purpose === 'response' && result.email_notified === true && mail?.config.enabled && !(await mail.send(mail.config, researchMailReference(config.hmacKey, subjectHash)))) throw new Error('mail');
    return reply(200, { status: 'revoked' });
  } catch { return reply(503, { code: 'storage_unavailable' }); }
}
