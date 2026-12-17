// Codice invito dei circoli (Polpo-AI/team #195, scelta di Davide del 17/12/2026): ogni email di outreach porta un
// codice opaco per circolo nel frammento del link (#c=…), che non arriva mai al server, ai log o ai Referer. Il sito lo
// salva solo come «questionario compilato» (senza legarlo alle risposte, che restano anonime) e accanto al recapito.
export const INVITE_CODE = /^[0-9A-HJKMNP-TV-Z]{10}$/;

export function inviteCode(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const code = value.trim().toUpperCase();
  return INVITE_CODE.test(code) ? code : null;
}

/** Legge il codice dal frammento dell'indirizzo (#c=XXXXXXXXXX), ignorando tutto il resto. */
export function inviteFromHash(hash: string): string | null {
  const match = /(?:^#|&)c=([0-9A-Za-z]{10})(?=&|$)/.exec(hash || '');
  return match ? inviteCode(match[1]) : null;
}
