// Elenco dei recapiti dei circoli per Team Hub (Polpo-AI/team #195). Lo chiede solo Team Hub, con il token condiviso
// RESEARCH_HUB_EXPORT_SECRET (almeno 32 caratteri), e riceve solo i recapiti con consenso di ricontatto per la ricerca
// attivo e non scaduto. Nessun dato personale nei log; risposta mai in cache.
import { timingSafeEqual } from 'node:crypto';

export type HubContact = { id: string; club_name: string; contact_name: string | null; email: string | null; phone: string | null; acquired_at: string };
type Store = { rpc<T>(name: string, body: object): Promise<T> };
const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };

export function hubAuthorized(request: Request, secret: string) {
  const expected = Buffer.from(`Bearer ${secret}`), actual = Buffer.from(request.headers.get('authorization') || '');
  return secret.length >= 32 && actual.length === expected.length && timingSafeEqual(actual, expected);
}

export async function exportClubContacts(request: Request, secret: string, store: Store | null) {
  if (!hubAuthorized(request, secret)) return Response.json({ code: 'unauthorized' }, { status: 401, headers });
  if (!store) return Response.json({ code: 'storage_unavailable' }, { status: 503, headers });
  try {
    const data = await store.rpc<{ contacts: HubContact[]; generated_at: string }>('research_club_contacts_for_hub', {});
    if (!data || !Array.isArray(data.contacts)) throw new Error('storage');
    return Response.json({ contacts: data.contacts, generated_at: data.generated_at }, { headers });
  } catch {
    return Response.json({ code: 'storage_unavailable' }, { status: 503, headers });
  }
}
