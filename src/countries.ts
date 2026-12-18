/**
 * Country names as CellarTracker and Vivino write them, to the codes the
 * flag-icons package names its flags by (ISO 3166-1 alpha-2, lower case, plus
 * the UK's nations). Pure, so it can be tested without a browser.
 */
const CODES: Record<string, string> = {
  argentina: 'ar',
  armenia: 'am',
  australia: 'au',
  austria: 'at',
  canada: 'ca',
  chile: 'cl',
  china: 'cn',
  croatia: 'hr',
  denmark: 'dk',
  england: 'gb-eng',
  france: 'fr',
  georgia: 'ge',
  germany: 'de',
  greece: 'gr',
  hungary: 'hu',
  israel: 'il',
  italy: 'it',
  japan: 'jp',
  lebanon: 'lb',
  mexico: 'mx',
  moldova: 'md',
  'new zealand': 'nz',
  portugal: 'pt',
  romania: 'ro',
  scotland: 'gb-sct',
  slovenia: 'si',
  'south africa': 'za',
  spain: 'es',
  switzerland: 'ch',
  thailand: 'th',
  turkey: 'tr',
  ukraine: 'ua',
  'united kingdom': 'gb',
  uk: 'gb',
  'united states': 'us',
  usa: 'us',
  uruguay: 'uy',
  wales: 'gb-wls',
};

/** The flag code for a country, or null when it isn't one we know. */
export function countryCode(country: string | null | undefined): string | null {
  return CODES[(country ?? '').trim().toLowerCase()] ?? null;
}

/** Every country with a flag, as it reads best, for suggesting while typing. */
export const COUNTRY_NAMES: readonly string[] = Object.keys(CODES)
  .map((key) => (key === 'uk' || key === 'usa' ? key.toUpperCase() : key.replace(/\b\w/g, (c) => c.toUpperCase())))
  .sort((a, b) => a.localeCompare(b));

/** Longest first, so "South Africa 2" isn't read as some shorter name. */
const BY_LENGTH = Object.keys(CODES).sort((a, b) => b.length - a.length);

/**
 * A rack column label read as a country and what follows it: "France 2" is
 * France's flag and "2". Null when it doesn't start with a country we have a
 * flag for ("Other"), so it's shown as written.
 */
export function labelFlag(label: string): { country: string; code: string; rest: string } | null {
  const text = label.trim();
  const lower = text.toLowerCase();
  for (const key of BY_LENGTH) {
    if (!lower.startsWith(key)) continue;
    const rest = text.slice(key.length);
    // A whole word only: "Uk" is in "Ukraine", and "Spain" isn't "Spainish".
    if (rest !== '' && !/^[\s\-–·:/]/.test(rest)) continue;
    return { country: text.slice(0, key.length), code: CODES[key]!, rest: rest.replace(/^[\s\-–·:/]+/, '') };
  }
  return null;
}
