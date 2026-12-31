// RAUC splits at the last hyphen, so a suffix can not contain one
const VERSION = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z]+(?:\.[0-9A-Za-z]+)*))?$/;
const NUMERIC = /^\d+$/;

/** Parts of a semantic version, build metadata is not used here. */
interface ParsedVersion {
  numbers: number[];
  /** Empty for a final release */
  prerelease: string[];
}

/**
 * Splits a semantic version into its parts.
 *
 * @param {string} version - Version without a leading `v`
 * @returns {ParsedVersion | null} - Parts, null when the text is not a version
 */
function parseVersion(version: string): ParsedVersion | null {
  const match = VERSION.exec(version);
  if (match === null) {
    return null;
  }
  return { numbers: match.slice(1, 4).map(Number), prerelease: match[4]?.split('.') ?? [] };
}

/**
 * Compares two pre-release identifiers, numbers sort before text.
 *
 * @param {string} a - First identifier
 * @param {string} b - Second identifier
 * @returns {number} - Negative, zero or positive like a sort callback
 */
function compareIdentifiers(a: string, b: string): number {
  const aNumeric = NUMERIC.test(a);
  const bNumeric = NUMERIC.test(b);
  if (aNumeric && bNumeric) {
    return Number(a) - Number(b);
  }
  if (aNumeric !== bNumeric) {
    return aNumeric ? -1 : 1;
  }
  return a === b ? 0 : a < b ? -1 : 1;
}

/**
 * Returns whether a text is a semantic version.
 *
 * @param {string} version - Text to check
 * @returns {boolean} - True for `1.2.3` and `1.2.3-rc.1`
 */
export function isVersion(version: string): boolean {
  return parseVersion(version) !== null;
}

/**
 * Returns whether a version is a pre-release such as `1.2.3-rc.1`.
 *
 * @param {string} version - Semantic version
 * @returns {boolean} - False for final releases and for anything that is no version
 */
export function isPrerelease(version: string): boolean {
  return (parseVersion(version)?.prerelease.length ?? 0) > 0;
}

/**
 * Compares two semantic versions in the order RAUC uses to refuse older updates.
 *
 * @param {string} a - First version
 * @param {string} b - Second version
 * @returns {number} - Negative, zero or positive like a sort callback
 * @throws {Error} If one of them is not a semantic version
 */
export function compareVersions(a: string, b: string): number {
  const left = parseVersion(a);
  const right = parseVersion(b);
  if (left === null || right === null) {
    throw new Error(`cannot compare the versions "${a}" and "${b}"`);
  }
  for (const [i, number] of left.numbers.entries()) {
    const difference = number - (right.numbers[i] ?? 0);
    if (difference !== 0) {
      return difference;
    }
  }
  if (left.prerelease.length === 0 || right.prerelease.length === 0) {
    // the final release comes after its pre-releases
    return right.prerelease.length - left.prerelease.length;
  }
  for (const [i, identifier] of left.prerelease.entries()) {
    const other = right.prerelease[i];
    if (other === undefined) {
      return 1;
    }
    const difference = compareIdentifiers(identifier, other);
    if (difference !== 0) {
      return difference;
    }
  }
  return left.prerelease.length - right.prerelease.length;
}
