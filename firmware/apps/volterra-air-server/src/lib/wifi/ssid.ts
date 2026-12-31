const HEX_BYTES = /^(?:[0-9a-f]{2})+$/i;
/** Control, format (bidi overrides), surrogate, private use and unassigned characters. */
const UNPRINTABLE = /\p{C}/gu;
const REPLACEMENT = '\u{FFFD}';

/**
 * Decodes network name bytes that nmcli can take as an argument.
 *
 * @param {string} hex - Network name bytes as hex
 * @returns {string | null} - Exact name, null when the bytes are not UTF-8 or contain NUL
 */
export function ssidFromHex(hex: string): string | null {
  if (!HEX_BYTES.test(hex)) {
    return null;
  }
  try {
    const name = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(
      Buffer.from(hex, 'hex'),
    );
    return name.includes('\0') ? null : name;
  } catch {
    return null;
  }
}

/**
 * Builds a name that is safe to show and to log, for any bytes.
 *
 * @param {string} hex - Network name bytes as hex
 * @returns {string} - Text without control and direction characters, unreadable bytes replaced
 */
export function printableSsid(hex: string): string {
  return printable(Buffer.from(hex, 'hex').toString('utf-8'));
}

/**
 * Replaces characters that are invisible or change the direction of the surrounding text.
 *
 * @param {string} text - Untrusted text
 * @returns {string} - Printable text
 */
export function printable(text: string): string {
  return text.replace(UNPRINTABLE, REPLACEMENT);
}
