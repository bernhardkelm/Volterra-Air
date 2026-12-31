import type { AnimationEntry } from './animation.js';
import type { OwnToneOutput } from './owntone.js';
import type { UpdateStatus } from './update.js';

/** Zone definition, created in the zone setup. */
export interface ZoneConfig {
  /** Encoder index (1 to 3) that identifies this zone and its rotary encoder. */
  encoderIndex: number;
  /** Human-readable zone name, max 32 characters. */
  name: string;
  /** OwnTone output IDs assigned to this zone. */
  assignedOutputIds: number[];
}

/** Live zone state combining static config with runtime volume and enable state. */
export interface Zone extends ZoneConfig {
  /** Whether this zone is currently active (unmuted). */
  enabled: boolean;
  /** Effective volume sent to OwnTone outputs (0 to 100). Clamped by master volume. */
  volume: number;
  /** Intended zone volume before master scaling (0 to 100). What the encoder/UI sets. */
  intendedVolume: number;
  /** ID of the animation to play when audio is active. Absent = use default 'playing'. */
  playingAnimation?: string;
  /** ID of the animation shown when the zone is idle. Absent = use default zone placeholder. */
  placeholderAnimation?: string;
}

/** Full application state broadcast to WebSocket clients and returned by REST endpoints. */
export interface AppState {
  /** Master volume scalar applied on top of each zone's intendedVolume (0 to 100). */
  masterVolume: number;
  /** When false, all outputs are deselected and audio stops regardless of zone state. */
  masterEnabled: boolean;
  /** All configured zones in order. */
  zones: Zone[];
  /** OwnTone output IDs that are hidden from the zone assignment UI. */
  ignoredOutputIds: number[];
  /** LED matrix brightness (0 to 15, HT16K33 native scale). Absent = 15 (max). */
  ledBrightness?: number;
  /** Whether the device looks for updates by itself once a day. */
  dailyUpdateCheck: boolean;
  /** Whether test versions are offered as updates too. */
  testVersions: boolean;
  /** False until the zones were set up, the web UI then opens the zone setup. */
  zonesReady: boolean;
}

/** One zone as chosen in the zone setup. */
export interface ZoneSetup {
  /** Encoder index (1 to 3) of the knob and matrix that belong to the zone. */
  encoderIndex: number;
  /** Zone name, max 32 characters. */
  name: string;
  /** ID of the animation shown as the zone's icon while it is idle. */
  iconId: string;
  /** OwnTone output IDs that play in the zone. */
  outputIds: number[];
}

/** Body of PUT /api/zones, replaces all zones and the ignored speakers at once. */
export interface ZoneSetupRequest {
  /** OwnTone output IDs to hide. */
  ignoredOutputIds: number[];
  /** One to three zones. */
  zones: ZoneSetup[];
}

/** Messages sent from the browser client to the server over WebSocket (low-latency controls). */
export type WsClientMessage =
  | { type: 'setZoneVolume'; zoneIndex: number; volume: number }
  | { type: 'setZoneEnabled'; zoneIndex: number; enabled: boolean }
  | { type: 'setMasterVolume'; volume: number }
  | { type: 'setMasterEnabled'; enabled: boolean };

/** Messages pushed from the server to all connected browser clients over WebSocket. */
export type WsServerMessage =
  | { type: 'state'; payload: AppState }
  | { type: 'error'; message: string }
  | { type: 'outputs'; payload: OwnToneOutput[] }
  | { type: 'status'; payload: HardwareStatus }
  | { type: 'update'; payload: UpdateStatus }
  /** Full animation library, sent after every persisted create, update, delete or duplicate. */
  | { type: 'animations'; payload: AnimationEntry[] };

/** Hardware component health snapshot broadcast every 2 seconds over WebSocket. */
export interface HardwareStatus {
  /** Server process uptime in seconds. */
  uptime: number;
  /** Version of the system image, null when the server does not run from one. */
  imageVersion: string | null;
  /** LED matrix I2C driver availability. */
  matrix: { available: boolean };
  /** Rotary encoder gpiomon process state. */
  encoder: { running: boolean };
  /** OwnTone WebSocket connection state. */
  owntone: { connected: boolean };
  /** FIFO audio pipe process state. */
  audioPipe: { running: boolean };
}
