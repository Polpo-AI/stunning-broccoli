// Provenienza di una richiesta di consulenza: da dove è arrivata la visita che ha portato al modulo.
// Raccolta solo nella memoria della pagina (niente cookie né storage) e inviata soltanto con il modulo.
// Niente testo libero dall'URL o dal referrer: pagine dalla sitemap, sito di provenienza e utm da liste di valori ammessi.

export type Attribution = {
  landingPath: string;   // prima pagina aperta in questa visita
  previousPath: string;  // pagina da cui si è arrivati a /contatti
  referrerHost: string;  // sito esterno di provenienza, ricondotto a un nome della lista (o "altro")
  utmSource: string;
  utmMedium: string;
  utmCampaign: string;
};

const EMPTY: Attribution = { landingPath: '', previousPath: '', referrerHost: '', utmSource: '', utmMedium: '', utmCampaign: '' };

/** Valori utm ammessi: un valore diverso diventa "altro", così un nome scritto nel link non arriva mai al CRM. */
export const UTM_SOURCES = ['google', 'bing', 'linkedin', 'facebook', 'instagram', 'whatsapp', 'youtube', 'tiktok', 'newsletter', 'email', 'chatgpt', 'perplexity'] as const;
export const UTM_MEDIUMS = ['cpc', 'paid_social', 'social', 'email', 'referral', 'organic', 'qr', 'whatsapp', 'offline'] as const;
/** Campagne attive: aggiungere qui il codice prima di usarlo nei link. */
export const UTM_CAMPAIGNS: readonly string[] = [];

const PATH = /^\/[a-z0-9-]{0,80}$/;

/**
 * Siti di provenienza riconosciuti. Un hostname può contenere qualsiasi cosa (anche un nome o un telefono
 * in un sottodominio), quindi non viene mai conservato: si conserva solo il nome della voce, altrimenti "altro".
 */
const REFERRERS: readonly [string, RegExp][] = [
  ['gemini', /(^|\.)gemini\.google\.com$/],
  ['google', /(^|\.)google\.[a-z]{2,3}(\.[a-z]{2})?$/],
  ['bing', /(^|\.)bing\.com$/],
  ['duckduckgo', /(^|\.)duckduckgo\.com$/],
  ['yahoo', /(^|\.)yahoo\.[a-z]{2,3}(\.[a-z]{2})?$/],
  ['ecosia', /(^|\.)ecosia\.org$/],
  ['linkedin', /(^|\.)(linkedin\.com|lnkd\.in)$/],
  ['facebook', /(^|\.)(facebook\.com|fb\.com)$/],
  ['instagram', /(^|\.)instagram\.com$/],
  ['x', /(^|\.)(x\.com|twitter\.com|t\.co)$/],
  ['youtube', /(^|\.)youtube\.com$/],
  ['tiktok', /(^|\.)tiktok\.com$/],
  ['whatsapp', /(^|\.)(whatsapp\.com|wa\.me)$/],
  ['chatgpt', /(^|\.)(chatgpt\.com|chat\.openai\.com)$/],
  ['perplexity', /(^|\.)perplexity\.ai$/],
  ['copilot', /(^|\.)copilot\.microsoft\.com$/],
  ['claude', /(^|\.)claude\.ai$/],
];
export const REFERRER_NAMES = [...REFERRERS.map(([name]) => name), 'altro'] as const;

/** Nome del sito di provenienza dalla lista, "altro" se sconosciuto, vuoto se assente. */
export function referrerName(hostname: string): string {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '');
  if (!host) return '';
  return REFERRERS.find(([, pattern]) => pattern.test(host))?.[0] ?? 'altro';
}

function allowed(value: unknown, list: readonly string[]): string {
  if (typeof value !== 'string' || !value) return '';
  const clean = value.trim().toLowerCase();
  return list.includes(clean) ? clean : 'altro';
}

function path(value: unknown, knownPaths?: ReadonlySet<string>): string {
  return typeof value === 'string' && PATH.test(value) && knownPaths?.has(value) ? value : '';
}

/**
 * Ripulisce la provenienza ricevuta dal browser. I percorsi restano solo se sono pagine del sito
 * (knownPaths, dalla sitemap): senza elenco vengono scartati. Non fallisce mai: un valore strano si perde.
 */
export function cleanAttribution(input: unknown, knownPaths?: ReadonlySet<string>): Attribution | undefined {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return undefined;
  const v = input as Record<string, unknown>;
  const result: Attribution = {
    landingPath: path(v.landingPath, knownPaths),
    previousPath: path(v.previousPath, knownPaths),
    referrerHost: allowed(v.referrerHost, REFERRER_NAMES),
    utmSource: allowed(v.utmSource, UTM_SOURCES),
    utmMedium: allowed(v.utmMedium, UTM_MEDIUMS),
    utmCampaign: allowed(v.utmCampaign, UTM_CAMPAIGNS),
  };
  return Object.values(result).some(Boolean) ? result : undefined;
}

/** Valori letti dall'URL e dal referrer della prima pagina della visita, già filtrati (tranne i percorsi). */
export function attributionFromLanding(href: string, referrer: string): Attribution {
  const result = { ...EMPTY };
  try {
    const url = new URL(href);
    result.landingPath = url.pathname;
    result.utmSource = allowed(url.searchParams.get('utm_source'), UTM_SOURCES);
    result.utmMedium = allowed(url.searchParams.get('utm_medium'), UTM_MEDIUMS);
    result.utmCampaign = allowed(url.searchParams.get('utm_campaign'), UTM_CAMPAIGNS);
    const ref = referrer ? new URL(referrer) : null;
    if (ref && /^https?:$/.test(ref.protocol) && ref.hostname !== url.hostname) result.referrerHost = referrerName(ref.hostname);
  } catch { /* URL o referrer non validi: provenienza vuota */ }
  return result;
}

/** Riga leggibile per il CRM, per esempio "ingresso /settori · da /metodo · sito google · utm linkedin/social/-". */
export function describeAttribution(a: Attribution | undefined): string {
  if (!a) return '';
  const parts = [
    a.landingPath && `ingresso ${a.landingPath}`,
    a.previousPath && `da ${a.previousPath}`,
    a.referrerHost && `sito ${a.referrerHost}`,
    (a.utmSource || a.utmMedium || a.utmCampaign) && `utm ${[a.utmSource || '-', a.utmMedium || '-', a.utmCampaign || '-'].join('/')}`,
  ].filter(Boolean);
  return parts.join(' · ');
}

// Stato della visita, solo in memoria: si perde ricaricando la pagina o chiudendo la scheda.
let visit: Attribution | null = null;
let currentPath = '';

/** Da chiamare a ogni cambio di percorso lato client. */
export function noteNavigation(href: string, referrer: string) {
  let pathname = '';
  try { pathname = new URL(href).pathname; } catch { return; }
  if (!visit) visit = attributionFromLanding(href, referrer);
  if (pathname !== currentPath) {
    if (currentPath) visit.previousPath = currentPath;
    currentPath = pathname;
  }
}

/** Provenienza da allegare al modulo; il server la filtra di nuovo. */
export function visitAttribution(): Attribution | undefined {
  return visit ? { ...visit } : undefined;
}
