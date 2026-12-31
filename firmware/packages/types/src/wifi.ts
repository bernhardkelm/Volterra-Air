/** How a network is protected. `unsupported` networks (WEP, enterprise, OWE) can not be joined. */
export type WifiSecurity = 'open' | 'wpa' | 'wpa3' | 'unsupported';

/** One network found by the scan, access points with the same name are merged. */
export interface WifiNetwork {
  /** Raw network name bytes as lower-case hex, the identity used when connecting. */
  id: string;
  /** Printable name, bytes that can not be shown are replaced. Untrusted text from the air. */
  name: string;
  /** Strength of the best access point in percent (0 to 100). */
  signal: number;
  security: WifiSecurity;
}

/** Why a connection attempt failed. */
export type WifiFailureReason =
  'wrong-password' | 'not-found' | 'no-address' | 'timeout' | 'failed';

/**
 * Phase of the setup session: `starting` scans and opens the hotspot, `hotspot` waits for the
 * form, `connecting` has the hotspot closed, `connected` shows the success on the matrices.
 */
export type WifiSetupPhase = 'inactive' | 'starting' | 'hotspot' | 'connecting' | 'connected';

/** Last failed attempt of the current setup session. */
export interface WifiSetupFailure {
  networkName: string;
  reason: WifiFailureReason;
}

/** Outcome of the last SSH login request of the current setup session, never the password. */
export interface AccessResult {
  userName: string;
  ok: boolean;
}

/** Answer of GET /api/wifi/setup. Lists are empty while `phase` is `inactive`. */
export interface WifiSetupState {
  phase: WifiSetupPhase;
  networks: WifiNetwork[];
  /** Two-letter codes the regulatory database knows. */
  countries: string[];
  /** Country in use, null when none was chosen yet. */
  country: string | null;
  failure: WifiSetupFailure | null;
  access: AccessResult | null;
  /** mDNS name the device has in the home network, e.g. `volterra.local`. */
  deviceHost: string;
}

/** SSH account to set up, sent together with the Wi-Fi data. */
export interface AccessRequest {
  userName: string;
  password: string;
}

/** Body of POST /api/wifi/setup/connect. */
export interface WifiConnectRequest {
  /** Network from the scan, or null when `hiddenName` is used. */
  networkId: string | null;
  /** Name of a network that does not announce itself, or null when `networkId` is used. */
  hiddenName: string | null;
  /** Null for an open network. */
  password: string | null;
  /** Two-letter country code from `WifiSetupState.countries`. */
  country: string;
  /** Null leaves SSH as it is. */
  access: AccessRequest | null;
}

/** Wi-Fi connection the device currently uses. */
export interface WifiConnection {
  name: string;
  /** Strength in percent (0 to 100). */
  signal: number;
  /** IPv4 address, null while there is none. */
  address: string | null;
}

/** Answer of GET /api/wifi. */
export interface WifiStatus {
  /** False when the device does not manage its Wi-Fi itself, the other fields are then unset. */
  supported: boolean;
  setupActive: boolean;
  connection: WifiConnection | null;
}
