import type { Audience } from './questions';

export const RESEARCH_PRIVACY_VERSION = 'padel-research-privacy-v5';
/** La survey beauty ha un'informativa sua (/ricerca/beauty/informativa): quella padel resta alla v5. */
export const BEAUTY_PRIVACY_VERSION = 'beauty-research-privacy-v1';
export const privacyVersion = (audience: Audience) => audience === 'beauty' ? BEAUTY_PRIVACY_VERSION : RESEARCH_PRIVACY_VERSION;
export const privacyPath = (audience: Audience) => audience === 'beauty' ? '/ricerca/beauty/informativa' : '/ricerca/informativa';
