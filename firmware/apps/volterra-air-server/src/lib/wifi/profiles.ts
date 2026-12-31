import type { WifiTarget } from './backend.js';

/** Name of the hotspot, shown in the phone's Wi-Fi list. */
const HOTSPOT_SSID = 'Volterra Setup';
/** Fixed, dnsmasq answers every name with it, see firmware/systemd/volterra-captive-dns.conf. */
export const HOTSPOT_ADDRESS = '10.42.0.1';

/** Profile names in NetworkManager. The first two only exist in memory during a session. */
export const PROFILE = {
  HOTSPOT: 'volterra-setup',
  CANDIDATE: 'volterra-wifi-candidate',
  SAVED: 'volterra-wifi',
} as const;

/**
 * Builds the arguments that add the hotspot profile, in memory only and without its password.
 *
 * @param {string} device - Wi-Fi interface name
 * @returns {string[]} - nmcli arguments
 */
export function hotspotProfileArgs(device: string): string[] {
  return [
    ...['connection', 'add', 'type', 'wifi', 'save', 'no'],
    ...['con-name', PROFILE.HOTSPOT, 'ifname', device, 'autoconnect', 'no'],
    ...['ssid', HOTSPOT_SSID, 'wifi.mode', 'ap', 'wifi.band', 'bg'],
    ...['wifi-sec.key-mgmt', 'wpa-psk', 'wifi-sec.proto', 'rsn'],
    ...['wifi-sec.pairwise', 'ccmp', 'wifi-sec.group', 'ccmp'],
    // without protected frames NetworkManager offers plain WPA2, which every phone joins
    ...['wifi-sec.pmf', 'disable', 'wifi-sec.wps-method', 'disabled'],
    ...['ipv4.method', 'shared', 'ipv4.addresses', `${HOTSPOT_ADDRESS}/24`],
    ...['ipv6.method', 'disabled'],
  ];
}

/**
 * Builds the arguments that add the profile of a network to try, in memory only and without its
 * password. Autoconnect stays off until the attempt has succeeded.
 *
 * @param {string} device - Wi-Fi interface name
 * @param {WifiTarget} target - Network to join
 * @returns {string[]} - nmcli arguments
 */
export function candidateProfileArgs(device: string, target: WifiTarget): string[] {
  const args = [
    ...['connection', 'add', 'type', 'wifi', 'save', 'no'],
    ...['con-name', PROFILE.CANDIDATE, 'ifname', device, 'autoconnect', 'no'],
    // nmcli takes the argument after a property name as its value, also with a leading dash
    ...['ssid', target.ssid, 'wifi.hidden', target.hidden ? 'yes' : 'no'],
  ];
  if (target.security !== 'open') {
    args.push('wifi-sec.key-mgmt', target.security === 'wpa3' ? 'sae' : 'wpa-psk');
    args.push('wifi-sec.wps-method', 'disabled');
  }
  return args;
}

/**
 * Builds the arguments that turn the working candidate into the saved network. nmcli writes a
 * modified profile to disk, NetworkManager keeps the password it already holds for it.
 *
 * @returns {string[]} - nmcli arguments
 */
export function promoteCandidateArgs(): string[] {
  return [
    ...['connection', 'modify', 'id', PROFILE.CANDIDATE],
    ...['connection.id', PROFILE.SAVED, 'connection.autoconnect', 'yes'],
    // 0 retries forever, the default gives up for a while after four failures
    ...['connection.autoconnect-retries', '0'],
    ...['connection.autoconnect-priority', '10'],
  ];
}
