import type { WifiConnection, WifiFailureReason, WifiNetwork } from '@volterra/types';
import type { NetworkLinks, WifiBackend, WifiTarget } from './backend.js';
import { EXIT_NOT_FOUND, NmcliError, nmcli } from './nmcli.js';
import { NETWORK_FIELDS, classifyFailure, parseNetworks, parseTerse } from './nmcli-parse.js';
import { withPasswdFile } from './passwd-file.js';
import {
  HOTSPOT_ADDRESS,
  PROFILE,
  candidateProfileArgs,
  hotspotProfileArgs,
  promoteCandidateArgs,
} from './profiles.js';
import { printableSsid } from './ssid.js';

const WIFI_TYPE = '802-11-wireless';
const SCAN_WAIT_S = 20;
const HOTSPOT_WAIT_S = 30;
// three association attempts of 25 s each plus DHCP
const CONNECT_WAIT_S = 120;
const NO_LINK_STATES: readonly string[] = ['unavailable', 'unmanaged', 'unknown'];

interface Device {
  name: string;
  type: string;
  state: string;
  connection: string;
}

/**
 * Lists the network devices NetworkManager knows.
 *
 * @returns {Promise<Device[]>} - Devices with their state and active profile
 */
async function listDevices(): Promise<Device[]> {
  const output = await nmcli(['-t', '-f', 'DEVICE,TYPE,STATE,CONNECTION', 'device']);
  return parseTerse(output).map(([name = '', type = '', state = '', connection = '']) => ({
    name,
    type,
    state,
    connection,
  }));
}

/**
 * Returns the name of the Wi-Fi interface.
 *
 * @returns {Promise<string>} - Interface name such as wlan0
 * @throws {Error} If there is no Wi-Fi interface
 */
async function wifiDevice(): Promise<string> {
  const device = (await listDevices()).find(({ type }) => type === 'wifi');
  if (device === undefined) {
    throw new Error('No Wi-Fi device found');
  }
  return device.name;
}

/**
 * Deletes a profile, also when it is active. A missing profile is not an error.
 *
 * @param {'id' | 'uuid'} key - Kind of identifier
 * @param {string} value - Profile name or UUID
 * @returns {Promise<void>} - Resolves once the profile is gone
 */
async function deleteProfile(key: 'id' | 'uuid', value: string): Promise<void> {
  try {
    await nmcli(['connection', 'delete', key, value]);
  } catch (err: unknown) {
    if (!(err instanceof NmcliError) || err.exitCode !== EXIT_NOT_FOUND) {
      throw err;
    }
  }
}

/**
 * Lists the UUIDs of the networks the setup has saved earlier.
 *
 * @returns {Promise<string[]>} - Profile UUIDs
 */
async function savedProfileUuids(): Promise<string[]> {
  const rows = parseTerse(await nmcli(['-t', '-f', 'UUID,TYPE,NAME', 'connection', 'show']));
  return rows
    .filter(([, type, name]) => type === WIFI_TYPE && name === PROFILE.SAVED)
    .map(([uuid = '']) => uuid);
}

/** Drives NetworkManager through nmcli, authorised by the polkit rule 50-volterra.rules. */
export class NetworkManagerBackend implements WifiBackend {
  readonly hotspotAddress = HOTSPOT_ADDRESS;

  /**
   * Deletes the in-memory profiles an interrupted session left behind.
   *
   * @returns {Promise<void>} - Resolves once both are gone
   */
  async cleanUp(): Promise<void> {
    await deleteProfile('id', PROFILE.HOTSPOT);
    await deleteProfile('id', PROFILE.CANDIDATE);
  }

  /**
   * Reads the state of cable, Wi-Fi device and saved networks.
   *
   * @returns {Promise<NetworkLinks>} - Current links
   */
  async getLinks(): Promise<NetworkLinks> {
    const [devices, profiles, general] = await Promise.all([
      listDevices(),
      nmcli(['-t', '-f', 'TYPE,AUTOCONNECT', 'connection', 'show']),
      nmcli(['-t', '-f', 'STARTUP', 'general']),
    ]);
    return {
      ethernet: devices.some((d) => d.type === 'ethernet' && !NO_LINK_STATES.includes(d.state)),
      savedNetwork: parseTerse(profiles).some(
        ([type, autoconnect]) => type === WIFI_TYPE && autoconnect === 'yes',
      ),
      wifiReady: devices.some((d) => d.type === 'wifi' && !NO_LINK_STATES.includes(d.state)),
      startupComplete: general.trim() === 'started',
    };
  }

  /**
   * Scans for networks and waits for the result.
   *
   * @param {AbortSignal} signal - Ends the scan early
   * @returns {Promise<WifiNetwork[]>} - Merged networks, strongest first
   */
  async scan(signal: AbortSignal): Promise<WifiNetwork[]> {
    const device = await wifiDevice();
    const list = ['device', 'wifi', 'list', 'ifname', device, '--rescan', 'yes'];
    const output = await nmcli(['-t', '-f', NETWORK_FIELDS, ...list], {
      waitSeconds: SCAN_WAIT_S,
      signal,
    });
    return parseNetworks(output);
  }

  /**
   * Opens the WPA2 hotspot with DHCP and DNS.
   *
   * @param {string} code - Hotspot password
   * @param {AbortSignal} signal - Ends the attempt early
   * @returns {Promise<void>} - Resolves once phones can join
   */
  async openHotspot(code: string, signal: AbortSignal): Promise<void> {
    const device = await wifiDevice();
    await deleteProfile('id', PROFILE.HOTSPOT);
    await nmcli(hotspotProfileArgs(device), { signal });
    await this.activate(PROFILE.HOTSPOT, code, HOTSPOT_WAIT_S, signal);
  }

  /**
   * Closes the hotspot, NetworkManager then returns to a saved network by itself.
   *
   * @returns {Promise<void>} - Resolves once the hotspot is gone
   */
  async closeHotspot(): Promise<void> {
    await deleteProfile('id', PROFILE.HOTSPOT);
  }

  /**
   * Joins a network through an in-memory profile and saves it only once it works. The network
   * saved before is replaced then, and stays untouched after a failure.
   *
   * @param {WifiTarget} target - Network to join
   * @param {AbortSignal} signal - Ends the attempt early
   * @returns {Promise<WifiFailureReason | null>} - Null on success, otherwise the reason
   */
  async connect(target: WifiTarget, signal: AbortSignal): Promise<WifiFailureReason | null> {
    try {
      const device = await wifiDevice();
      await deleteProfile('id', PROFILE.CANDIDATE);
      await nmcli(candidateProfileArgs(device, target), { signal });
      await this.activate(PROFILE.CANDIDATE, target.password, CONNECT_WAIT_S, signal);
      const replaced = await savedProfileUuids();
      await nmcli(promoteCandidateArgs());
      await this.deleteReplaced(replaced);
      return null;
    } catch (err: unknown) {
      await deleteProfile('id', PROFILE.CANDIDATE);
      signal.throwIfAborted();
      console.warn('Wi-Fi setup: connection failed:', err instanceof Error ? err.message : err);
      return classifyFailure(err);
    }
  }

  /**
   * Reads the network the device is connected to.
   *
   * @returns {Promise<WifiConnection | null>} - Connection, null without one or in setup mode
   */
  async getConnection(): Promise<WifiConnection | null> {
    const device = (await listDevices()).find(
      (d) => d.type === 'wifi' && d.state.startsWith('connected'),
    );
    if (device === undefined || device.connection === PROFILE.HOTSPOT) {
      return null;
    }
    const list = ['device', 'wifi', 'list', 'ifname', device.name, '--rescan', 'no'];
    const [accessPoints, addresses] = await Promise.all([
      nmcli(['-t', '-f', 'IN-USE,SSID-HEX,SIGNAL', ...list]),
      nmcli(['-t', '-f', 'IP4.ADDRESS', 'device', 'show', device.name]),
    ]);
    const current = parseTerse(accessPoints).find(([inUse]) => inUse === '*');
    const cidr = parseTerse(addresses)[0]?.[1];
    return {
      name: current === undefined ? device.connection : printableSsid(current[1] ?? ''),
      signal: Number(current?.[2] ?? 0),
      address: cidr?.split('/')[0] ?? null,
    };
  }

  /**
   * Activates a profile, handing its password over in a passwd-file. nmcli acts as the secret
   * agent, so the password is in no argument and NetworkManager stores it with the profile.
   *
   * @param {string} name - Profile name
   * @param {string | null} password - Password, null for an open network
   * @param {number} waitSeconds - Seconds the activation may take
   * @param {AbortSignal} signal - Ends the attempt early
   * @returns {Promise<void>} - Resolves once the profile is active
   */
  private async activate(
    name: string,
    password: string | null,
    waitSeconds: number,
    signal: AbortSignal,
  ): Promise<void> {
    const args = ['connection', 'up', 'id', name];
    if (password === null) {
      await nmcli(args, { waitSeconds, signal });
      return;
    }
    await withPasswdFile(password, (path) =>
      nmcli([...args, 'passwd-file', path], { waitSeconds, signal }),
    );
  }

  /**
   * Deletes the networks a new one has replaced. A failure is only logged, the new network has
   * the same priority and was used last, so NetworkManager still prefers it.
   *
   * @param {string[]} uuids - Profiles to delete
   * @returns {Promise<void>} - Resolves when done, never rejects
   */
  private async deleteReplaced(uuids: string[]): Promise<void> {
    for (const uuid of uuids) {
      try {
        await deleteProfile('uuid', uuid);
      } catch (err: unknown) {
        console.warn('Wi-Fi setup: old network not removed:', err);
      }
    }
  }
}
