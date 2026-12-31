import type { WifiConnection, WifiFailureReason, WifiNetwork } from '@volterra/types';

/** Network links as the setup state machine needs them. */
export interface NetworkLinks {
  /** A cable is plugged in and has a link, whether or not an address was assigned */
  ethernet: boolean;
  /** A Wi-Fi network is stored that NetworkManager joins by itself */
  savedNetwork: boolean;
  /** The Wi-Fi device can scan and open a hotspot */
  wifiReady: boolean;
  /** Nothing is being activated from boot any more */
  startupComplete: boolean;
}

/** Network to join, resolved from the scan or entered by name. */
export interface WifiTarget {
  /** Network name as text, only names that are valid UTF-8 without NUL can be joined */
  ssid: string;
  security: 'open' | 'wpa' | 'wpa3';
  hidden: boolean;
  /** Null for an open network */
  password: string | null;
}

/** Everything the setup does to the network, implemented by nmcli and by a fake. */
export interface WifiBackend {
  /** Address of the device in its own hotspot, null when there is no real hotspot */
  readonly hotspotAddress: string | null;
  /** Removes what an interrupted setup session left behind */
  cleanUp: () => Promise<void>;
  getLinks: () => Promise<NetworkLinks>;
  /** Scans once, rejects when the signal aborts */
  scan: (signal: AbortSignal) => Promise<WifiNetwork[]>;
  openHotspot: (code: string, signal: AbortSignal) => Promise<void>;
  /** Closing without an open hotspot is not an error */
  closeHotspot: () => Promise<void>;
  /**
   * Joins a network and stores it only on success. Resolves with null on success, with the
   * reason on failure, and rejects when the signal aborts. Leaves no trace unless it succeeds.
   */
  connect: (target: WifiTarget, signal: AbortSignal) => Promise<WifiFailureReason | null>;
  getConnection: () => Promise<WifiConnection | null>;
}
