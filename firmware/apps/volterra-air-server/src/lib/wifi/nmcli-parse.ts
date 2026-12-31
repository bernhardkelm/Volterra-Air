import type { WifiFailureReason, WifiNetwork, WifiSecurity } from '@volterra/types';
import { EXIT_TIMEOUT, NmcliError } from './nmcli.js';
import { printableSsid, ssidFromHex } from './ssid.js';

/** Fields for `device wifi list`, in the order parseNetworks() expects. */
export const NETWORK_FIELDS = 'SSID-HEX,SIGNAL,MODE,SECURITY';

/**
 * Splits terse nmcli output into rows of fields. nmcli escapes `:` and `\` inside a value with
 * a backslash.
 *
 * @param {string} output - Output of `nmcli --terse`
 * @returns {string[][]} - Unescaped fields per line
 */
export function parseTerse(output: string): string[][] {
  return output
    .split('\n')
    .filter((line) => line !== '')
    .map((line) => {
      const fields: string[] = [''];
      for (let i = 0; i < line.length; i++) {
        const char = line[i] ?? '';
        if (char === ':') {
          fields.push('');
          continue;
        }
        if (char === '\\') {
          i++;
          fields[fields.length - 1] += line[i] ?? '';
          continue;
        }
        fields[fields.length - 1] += char;
      }
      return fields;
    });
}

/**
 * Maps nmcli's SECURITY column to what the setup can do with the network.
 *
 * @param {string} value - Space separated list such as `WPA2 WPA3`, empty for an open network
 * @returns {WifiSecurity} - Kind of protection
 */
function parseSecurity(value: string): WifiSecurity {
  const kinds = value.split(' ').filter((kind) => kind !== '' && kind !== '--');
  // OWE-TM marks the open half of a transition network, it is joined like any open network
  if (kinds.every((kind) => kind === 'OWE-TM')) {
    return 'open';
  }
  if (!kinds.every((kind) => kind === 'WPA1' || kind === 'WPA2' || kind === 'WPA3')) {
    return 'unsupported';
  }
  return kinds.every((kind) => kind === 'WPA3') ? 'wpa3' : 'wpa';
}

/**
 * Builds the network list from the scan: one entry per name with the strongest access point,
 * strongest first. Networks without a name are left out, they are joined by entering the name.
 *
 * @param {string} output - Terse output of `device wifi list` with NETWORK_FIELDS
 * @returns {WifiNetwork[]} - Merged networks
 */
export function parseNetworks(output: string): WifiNetwork[] {
  const networks = new Map<string, WifiNetwork>();
  for (const [hex = '', signalText = '', mode = '', securityText = ''] of parseTerse(output)) {
    const id = hex.toLowerCase();
    if (mode !== 'Infra' || !/^(?:[0-9a-f]{2})+$/.test(id) || /^(?:00)+$/.test(id)) {
      continue;
    }
    const signal = Math.max(0, Math.min(100, Number(signalText) || 0));
    if ((networks.get(id)?.signal ?? -1) >= signal) {
      continue;
    }
    networks.set(id, {
      id,
      name: printableSsid(id),
      signal,
      security: ssidFromHex(id) === null ? 'unsupported' : parseSecurity(securityText),
    });
  }
  return [...networks.values()].sort((a, b) => b.signal - a.signal);
}

/** Untranslated NetworkManager state reasons, matched against nmcli's error output. */
const FAILURE_TEXTS: readonly (readonly [string, WifiFailureReason])[] = [
  ['Secrets were required, but not provided', 'wrong-password'],
  ['The Wi-Fi network could not be found', 'not-found'],
  ['IP configuration could not be reserved', 'no-address'],
  ['The IP configuration is no longer valid', 'no-address'],
  ['DHCP client', 'no-address'],
  ['took too long to authenticate', 'timeout'],
];

/**
 * Derives the failure reason from a failed `connection up`.
 *
 * @param {unknown} err - Rejection of nmcli()
 * @returns {WifiFailureReason} - Reason, `failed` when nmcli gave none that is known
 */
export function classifyFailure(err: unknown): WifiFailureReason {
  if (!(err instanceof NmcliError)) {
    return 'failed';
  }
  const known = FAILURE_TEXTS.find(([text]) => err.message.includes(text));
  if (known !== undefined) {
    return known[1];
  }
  return err.exitCode === EXIT_TIMEOUT ? 'timeout' : 'failed';
}
