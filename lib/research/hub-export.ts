// Elenco dei recapiti dei circoli per Team Hub (Polpo-AI/team #195). Lo chiede solo Team Hub, con il token condiviso
// RESEARCH_HUB_EXPORT_SECRET (almeno 32 caratteri), e riceve solo i recapiti con consenso di ricontatto per la ricerca
// attivo e non scaduto. Nessun dato personale nei log; risposta mai in cache.
import { timingSafeEqual } from 'node:crypto';

export type HubContact = { id: string; club_name: string | null; contact_name: string | null; email: string | null; phone: string | null; acquired_at: string; invite_code: string | null };
type Store = { rpc<T>(name: string, body: object): Promise<T> };
const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };

export function hubAuthorized(request: Request, secret: string) {
  const expected = Buffer.from(`Bearer ${secret}`), actual = Buffer.from(request.headers.get('authorization') || '');
  return secret.length >= 32 && actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function exportClubContacts(request: Request, secret: string, store: Store | null) {
  if (!hubAuthorized(request, secret)) return Response.json({ code: 'unauthorized' }, { status: 401, headers });
  // ?survey=beauty: foglio delle attività beauty. Senza parametro restano i circoli, come prima.
  const survey = new URL(request.url).searchParams.get('survey') ?? 'circoli';
  const rpc = survey === 'beauty' ? 'research_beauty_contacts_for_hub' : survey === 'circoli' ? 'research_club_contacts_for_hub' : null;
  if (!rpc) return Response.json({ code: 'invalid_survey' }, { status: 400, headers });
  if (!store) return Response.json({ code: 'storage_unavailable' }, { status: 503, headers });
  try {
    // completed_invites: codici dei circoli che hanno compilato (team#195), senza risposte né date precise.
    const data = await store.rpc<{ contacts: HubContact[]; completed_invites?: string[]; generated_at: string }>(rpc, {});
    if (!data || !Array.isArray(data.contacts)) throw new Error('storage');
    const completed = Array.isArray(data.completed_invites) ? data.completed_invites : [];
    return Response.json({ contacts: data.contacts, completed_invites: completed, generated_at: data.generated_at }, { headers });
  } catch {
    return Response.json({ code: 'storage_unavailable' }, { status: 503, headers });
  }
}
