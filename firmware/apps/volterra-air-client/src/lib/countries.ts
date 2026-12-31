/** Entry of the country field. */
export interface CountryOption {
  value: string;
  label: string;
  /** Lower case names it is found by: English, the language of the browser and the code */
  search: readonly string[];
}

/** Reads the time zones of a region, a getter in older browsers and a method in newer ones. */
interface LocaleWithTimeZones {
  getTimeZones?: () => string[] | undefined;
  timeZones?: string[];
}

/**
 * Names the countries in English and sorts them by name.
 *
 * @param {readonly string[]} codes - Two-letter country codes
 * @returns {CountryOption[]} - Options, a code without a known name is its own label
 */
export function countryOptions(codes: readonly string[]): CountryOption[] {
  const english = new Intl.DisplayNames(['en'], { type: 'region' });
  const local = new Intl.DisplayNames([...navigator.languages, 'en'], { type: 'region' });
  return codes
    .map((value) => {
      const label = english.of(value) ?? value;
      const names = [label, local.of(value) ?? label, value];
      return { value, label, search: names.map((name) => name.toLowerCase()) };
    })
    .sort((a, b) => a.label.localeCompare(b.label, 'en'));
}

/**
 * Finds countries by the beginning of a name, then by any part of it.
 *
 * @param {readonly CountryOption[]} options - All countries
 * @param {string} query - Typed text
 * @param {number} limit - Most results
 * @returns {CountryOption[]} - Best matches first, empty for an empty query
 */
export function findCountries(
  options: readonly CountryOption[],
  query: string,
  limit: number,
): CountryOption[] {
  const text = query.trim().toLowerCase();
  if (text === '') {
    return [];
  }
  const starts = options.filter(({ search }) => search.some((name) => name.startsWith(text)));
  const contains = options.filter(
    (option) => !starts.includes(option) && option.search.some((name) => name.includes(text)),
  );
  return [...starts, ...contains].slice(0, limit);
}

/**
 * Lists the time zones of a country.
 *
 * @param {string} code - Two-letter country code
 * @returns {string[]} - Time zone names, empty when the browser does not know them
 */
function timeZonesOf(code: string): string[] {
  const locale = new Intl.Locale(`und-${code}`) as unknown as LocaleWithTimeZones;
  return locale.getTimeZones?.() ?? locale.timeZones ?? [];
}

/**
 * Guesses the country from the time zone, then from the languages of the browser.
 *
 * @param {readonly string[]} codes - Accepted country codes
 * @returns {string} - Country code, empty when nothing names an accepted one
 */
export function guessCountry(codes: readonly string[]): string {
  const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
  const byZone = codes.filter((code) => timeZonesOf(code).includes(timeZone));
  const regions = navigator.languages
    // the default language of many browsers outside the US, it says nothing about the place
    .filter((tag) => tag !== 'en-US')
    .map((tag) => /-([A-Za-z]{2})\b/.exec(tag)?.[1]?.toUpperCase() ?? '');
  const candidates = byZone.length > 0 ? byZone : codes;
  return regions.find((region) => candidates.includes(region)) ?? byZone[0] ?? '';
}
