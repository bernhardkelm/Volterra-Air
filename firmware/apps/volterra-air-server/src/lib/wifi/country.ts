import { readFileSync } from 'node:fs';
import { WIFI_COUNTRIES_PATH, WIFI_COUNTRY_PATH } from '../data-paths.js';
import { writeFileAtomic } from '../atomic-file.js';

/** Wi-Fi country of the device, it decides which channels and power levels are allowed. */
export class WifiCountry {
  /** Codes the regulatory database knows, two capital letters each */
  readonly codes: readonly string[];
  private readonly apply: () => Promise<void>;
  private stored: string | null;

  /**
   * Loads the list of countries and the stored choice.
   *
   * @param {() => Promise<void>} apply - Hands the stored country to the kernel
   */
  constructor(apply: () => Promise<void>) {
    this.apply = apply;
    this.codes = readFileSync(WIFI_COUNTRIES_PATH, 'utf-8')
      .split('\n')
      .filter((code) => code !== '');
    this.stored = this.readStored();
  }

  /**
   * Returns the stored country.
   *
   * @returns {string | null} - Country code, null when none was chosen yet
   */
  get(): string | null {
    return this.stored;
  }

  /**
   * Stores a country and applies it. The unit applies the stored one again at every boot.
   *
   * @param {string} code - One of `codes`
   * @returns {Promise<void>} - Resolves once the kernel has the country
   */
  async set(code: string): Promise<void> {
    if (!this.codes.includes(code)) {
      throw new Error('Unknown Wi-Fi country');
    }
    await writeFileAtomic(WIFI_COUNTRY_PATH, `${code}\n`);
    this.stored = code;
    await this.apply();
  }

  /**
   * Reads the stored country, ignoring a missing file or an unknown code.
   *
   * @returns {string | null} - Country code or null
   */
  private readStored(): string | null {
    try {
      const code = readFileSync(WIFI_COUNTRY_PATH, 'utf-8').trim();
      return this.codes.includes(code) ? code : null;
    } catch {
      return null;
    }
  }
}
