import { randomInt } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import type {
  AccessRequest,
  AccessResult,
  WifiConnection,
  WifiNetwork,
  WifiSetupFailure,
  WifiSetupPhase,
} from '@volterra/types';
import type { NetworkLinks, WifiBackend, WifiTarget } from './backend.js';
import type { SetupSubmission } from './connect-request.js';
import type { WifiCountry } from './country.js';
import { needsSetup, watchLinks } from './network-watch.js';
import type { SetupDisplay } from './setup-display.js';
import { SessionEnded, SetupSession } from './setup-session.js';
import type { EndReason } from './setup-session.js';
import { printable } from './ssid.js';

/** Idle time after which setup ends, only when a saved network exists. */
const IDLE_TIMEOUT_MS = 15 * 60_000;
/** Time between answering the form and closing the hotspot, the page still reads its state. */
const HOTSPOT_CLOSE_DELAY_MS = 3000;
const HOTSPOT_ATTEMPTS = 3;
const HOTSPOT_RETRY_MS = 2000;
const SUCCESS_SHOWN_MS = 5000;
const FAILURE_SHOWN_MS = 3000;
/** Pause before setup is tried again when it broke down on a device without any network. */
const RESTART_DELAY_MS = 30_000;
const CODE_DIGITS = 8;

/** Phases that may follow each phase. */
const NEXT_PHASES: Readonly<Record<WifiSetupPhase, readonly WifiSetupPhase[]>> = {
  inactive: ['starting'],
  starting: ['hotspot', 'inactive'],
  hotspot: ['connecting', 'inactive'],
  connecting: ['connected', 'hotspot', 'inactive'],
  connected: ['inactive'],
};

/** Collaborators of the setup. */
interface WifiSetupDeps {
  backend: WifiBackend;
  display: SetupDisplay;
  country: Pick<WifiCountry, 'get' | 'set'>;
  /** Sets up an SSH account, rejects when it was refused */
  applyAccess: (request: AccessRequest) => Promise<void>;
  /** Hotspot password for every session, null for a new random one each time */
  fixedCode: string | null;
}

/**
 * Creates the hotspot password.
 *
 * @returns {string} - Random digits from a cryptographic source
 */
function createCode(): string {
  return String(randomInt(10 ** CODE_DIGITS)).padStart(CODE_DIGITS, '0');
}

/**
 * State machine of the Wi-Fi setup. It decides when setup starts and ends and in which order
 * things happen; the backend does the network work and the display shows the phase.
 *
 *   inactive   → starting    boot without cable and saved network, or long press
 *   starting   → hotspot     networks scanned, hotspot open
 *   hotspot    → connecting  form submitted
 *   connecting → connected   network joined and saved
 *   connecting → hotspot     attempt failed, same code
 *   connected  → inactive    success was shown
 *   any but connected → inactive   long press, cable plugged in, idle timeout, shutdown
 *
 * A cable that appears while connecting takes effect after the attempt, so a network that works
 * is still saved.
 */
export class WifiSetup {
  private readonly deps: WifiSetupDeps;
  private phase: WifiSetupPhase = 'inactive';
  private session: SetupSession | null = null;
  private running: Promise<void> = Promise.resolve();
  private readonly stopping = new AbortController();
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private networks: WifiNetwork[] = [];
  private failure: WifiSetupFailure | null = null;
  private access: AccessResult | null = null;
  private lastClientAt = 0;
  // null until the first reading of a session
  private hadEthernet: boolean | null = null;

  /**
   * Stores the collaborators, nothing happens before start().
   *
   * @param {WifiSetupDeps} deps - Network, display, country and SSH access
   */
  constructor(deps: WifiSetupDeps) {
    this.deps = deps;
  }

  /**
   * Starts setup when the device has no network, once NetworkManager has settled after boot.
   *
   * @returns {void}
   */
  start(): void {
    this.running = this.checkNetwork().catch((err: unknown) => {
      if (!this.stopping.signal.aborted) {
        console.error('Wi-Fi setup: network check failed:', err);
      }
    });
  }

  /**
   * Ends setup and waits until the hotspot is closed.
   *
   * @returns {Promise<void>} - Resolves when done, never rejects
   */
  async stop(): Promise<void> {
    this.clearRestart();
    this.stopping.abort(new SessionEnded('shutdown'));
    this.session?.end('shutdown');
    await this.running;
  }

  /**
   * Handles the long press: starts setup, or cancels it when it is active.
   *
   * @returns {void}
   */
  toggle(): void {
    if (this.stopping.signal.aborted || this.phase === 'connected') {
      return;
    }
    if (this.session !== null) {
      this.session.end('cancelled');
      return;
    }
    this.begin();
  }

  /**
   * Hands over a validated form. The network changes only after HOTSPOT_CLOSE_DELAY_MS, so the
   * request can be answered first.
   *
   * @param {SetupSubmission} submission - Validated form
   * @returns {boolean} - False when no form is expected right now
   */
  submit(submission: SetupSubmission): boolean {
    if (this.phase !== 'hotspot' || this.session?.submit(submission) !== true) {
      return false;
    }
    this.enter('connecting');
    return true;
  }

  /**
   * Restarts the idle timeout, called for every request in setup mode.
   *
   * @returns {void}
   */
  noteClient(): void {
    this.lastClientAt = performance.now();
  }

  /**
   * Returns whether the device is in setup mode.
   *
   * @returns {boolean} - True from the start of a session until its hotspot is closed
   */
  isActive(): boolean {
    return this.phase !== 'inactive';
  }

  /**
   * Returns what the setup page shows. Never contains the code or a password.
   *
   * @returns {{ phase: WifiSetupPhase; networks: WifiNetwork[]; country: string | null; failure: WifiSetupFailure | null; access: AccessResult | null }} - Snapshot
   */
  getState(): {
    phase: WifiSetupPhase;
    networks: WifiNetwork[];
    country: string | null;
    failure: WifiSetupFailure | null;
    access: AccessResult | null;
  } {
    const { phase, networks, failure, access } = this;
    return { phase, networks, country: this.deps.country.get(), failure, access };
  }

  /**
   * Returns the address of the device in its own hotspot.
   *
   * @returns {string | null} - IPv4 address, null without a real hotspot
   */
  getHotspotAddress(): string | null {
    return this.deps.backend.hotspotAddress;
  }

  /**
   * Returns the network the device is connected to.
   *
   * @returns {Promise<WifiConnection | null>} - Connection, null without one
   */
  getConnection(): Promise<WifiConnection | null> {
    return this.deps.backend.getConnection();
  }

  /**
   * Starts a session when the device has no network. A session started by hand in the meantime
   * goes first.
   *
   * @returns {Promise<void>} - Resolves once decided
   */
  private async checkNetwork(): Promise<void> {
    const isTaken = (): boolean => this.session !== null || this.stopping.signal.aborted;
    if (await needsSetup(this.deps.backend, isTaken, this.stopping.signal)) {
      this.begin();
    }
  }

  /**
   * Starts a session in the background.
   *
   * @returns {void}
   */
  private begin(): void {
    this.clearRestart();
    const session = new SetupSession(this.deps.fixedCode ?? createCode());
    this.session = session;
    this.forgetResults();
    this.hadEthernet = null;
    this.enter('starting');
    this.running = this.run(session);
  }

  /**
   * Drops what a session found out, outside setup mode everybody in the network can read the state.
   *
   * @returns {void}
   */
  private forgetResults(): void {
    this.networks = [];
    this.failure = null;
    this.access = null;
  }

  /**
   * Runs a session from the scan to the closed hotspot.
   *
   * @param {SetupSession} session - Session to run
   * @returns {Promise<void>} - Resolves when setup mode has ended, never rejects
   */
  private async run(session: SetupSession): Promise<void> {
    const { backend, display } = this.deps;
    const watch = new AbortController();
    let brokeDown = false;
    try {
      display.showBusy();
      const onLinks = (links: NetworkLinks): void => {
        this.checkLinks(session, links);
      };
      watchLinks(backend, onLinks, watch.signal).catch((err: unknown) => {
        console.error('Wi-Fi setup: link check stopped:', err);
      });
      this.networks = await this.scan(session.signal);
      await this.openHotspot(session);
      while (!(await this.handleSubmission(session))) {
        await this.reopenHotspot(session);
      }
    } catch (err: unknown) {
      if (!session.signal.aborted) {
        brokeDown = true;
        console.error('Wi-Fi setup failed:', err);
        display.showResult(false);
        await sleep(FAILURE_SHOWN_MS);
      }
    } finally {
      watch.abort();
    }
    try {
      await backend.closeHotspot();
    } catch (err: unknown) {
      console.error('Wi-Fi setup: hotspot not closed:', err);
    }
    display.clear();
    this.session = null;
    this.forgetResults();
    this.enter('inactive');
    if (brokeDown && !this.stopping.signal.aborted) {
      this.restartLater();
    }
  }

  /**
   * Waits for one form and acts on it.
   *
   * @param {SetupSession} session - Running session
   * @returns {Promise<boolean>} - True when the session is over, false to open the hotspot again
   */
  private async handleSubmission(session: SetupSession): Promise<boolean> {
    const { backend, display } = this.deps;
    const { target, country, access } = await session.waitForSubmission();
    this.failure = null;
    this.access = null;
    display.showBusy();
    await Promise.all([
      sleep(HOTSPOT_CLOSE_DELAY_MS),
      access === null ? undefined : this.applyAccess(access),
    ]);
    session.signal.throwIfAborted();
    await backend.closeHotspot();
    await this.setCountry(country);
    if (await this.connect(target, session)) {
      this.enter('connected');
      display.showResult(true);
      await sleep(SUCCESS_SHOWN_MS, undefined, { signal: session.signal });
      return true;
    }
    return session.pendingEnd !== null;
  }

  /**
   * Tries a network and remembers the reason when it fails.
   *
   * @param {WifiTarget} target - Network to join
   * @param {SetupSession} session - Running session
   * @returns {Promise<boolean>} - Whether the network was joined
   */
  private async connect(target: WifiTarget, session: SetupSession): Promise<boolean> {
    const reason = await this.deps.backend.connect(target, session.signal);
    if (reason !== null) {
      this.failure = { networkName: printable(target.ssid), reason };
    }
    return reason === null;
  }

  /**
   * Shows the failure and brings the hotspot back with the same code.
   *
   * @param {SetupSession} session - Running session
   * @returns {Promise<void>} - Resolves once phones can join again
   */
  private async reopenHotspot(session: SetupSession): Promise<void> {
    this.deps.display.showResult(false);
    await sleep(FAILURE_SHOWN_MS, undefined, { signal: session.signal });
    this.deps.display.showBusy();
    await this.openHotspot(session);
  }

  /**
   * Opens the hotspot and shows its code, retrying a few times.
   *
   * @param {SetupSession} session - Running session
   * @returns {Promise<void>} - Resolves once phones can join
   */
  private async openHotspot(session: SetupSession): Promise<void> {
    const { signal, code } = session;
    for (let attempt = 1; ; attempt++) {
      try {
        await this.deps.backend.openHotspot(code, signal);
        break;
      } catch (err: unknown) {
        signal.throwIfAborted();
        if (attempt === HOTSPOT_ATTEMPTS) {
          throw err;
        }
        console.warn('Wi-Fi setup: hotspot did not start, trying again:', err);
        await sleep(HOTSPOT_RETRY_MS, undefined, { signal });
      }
    }
    signal.throwIfAborted();
    this.noteClient();
    this.enter('hotspot');
    this.deps.display.showCode(code);
  }

  /**
   * Scans before the hotspot is open. A failed scan leaves the list empty, a network can then
   * still be entered by name.
   *
   * @param {AbortSignal} signal - Session signal
   * @returns {Promise<WifiNetwork[]>} - Networks found
   */
  private async scan(signal: AbortSignal): Promise<WifiNetwork[]> {
    try {
      return await this.deps.backend.scan(signal);
    } catch (err: unknown) {
      signal.throwIfAborted();
      console.warn('Wi-Fi setup: scan failed:', err);
      return [];
    }
  }

  /**
   * Sets the country. A failure is only logged, most networks also work without it.
   *
   * @param {string} code - Country code
   * @returns {Promise<void>} - Resolves when done, never rejects
   */
  private async setCountry(code: string): Promise<void> {
    try {
      await this.deps.country.set(code);
    } catch (err: unknown) {
      console.error('Wi-Fi setup: country not set:', err);
    }
  }

  /**
   * Sets up the SSH account and remembers whether it worked.
   *
   * @param {AccessRequest} request - User name and password
   * @returns {Promise<void>} - Resolves when done, never rejects
   */
  private async applyAccess(request: AccessRequest): Promise<void> {
    let ok = true;
    try {
      await this.deps.applyAccess(request);
    } catch (err: unknown) {
      ok = false;
      console.error('Wi-Fi setup: SSH login not set up:', err);
    }
    this.access = { userName: request.userName, ok };
  }

  /**
   * Ends the session when a cable is plugged in or when nobody uses it. A cable that had a link
   * from the start does not count, setup was then entered on purpose.
   *
   * @param {SetupSession} session - Running session
   * @param {NetworkLinks} links - Latest reading
   * @returns {void}
   */
  private checkLinks(session: SetupSession, links: NetworkLinks): void {
    if (links.ethernet && this.hadEthernet === false) {
      this.requestEnd(session, 'ethernet');
    }
    this.hadEthernet = links.ethernet;
    const idleMs = performance.now() - this.lastClientAt;
    if (this.phase === 'hotspot' && links.savedNetwork && idleMs >= IDLE_TIMEOUT_MS) {
      this.requestEnd(session, 'idle');
    }
  }

  /**
   * Ends a session, after the running attempt when it is connecting.
   *
   * @param {SetupSession} session - Session to end
   * @param {EndReason} reason - Why it ends
   * @returns {void}
   */
  private requestEnd(session: SetupSession, reason: EndReason): void {
    if (this.phase === 'connecting') {
      session.pendingEnd = reason;
    } else if (this.phase !== 'connected') {
      session.end(reason);
    }
  }

  /**
   * Checks the network again after a pause, for a device nobody could reach otherwise.
   *
   * @returns {void}
   */
  private restartLater(): void {
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null;
      this.start();
    }, RESTART_DELAY_MS);
  }

  /**
   * Cancels a pending restart.
   *
   * @returns {void}
   */
  private clearRestart(): void {
    if (this.restartTimer !== null) {
      clearTimeout(this.restartTimer);
      this.restartTimer = null;
    }
  }

  /**
   * Changes the phase.
   *
   * @param {WifiSetupPhase} next - Phase to enter
   * @returns {void}
   * @throws {Error} If the phase can not follow the current one
   */
  private enter(next: WifiSetupPhase): void {
    if (!NEXT_PHASES[this.phase].includes(next)) {
      throw new Error(`Invalid setup transition ${this.phase} to ${next}`);
    }
    this.phase = next;
    console.log(`Wi-Fi setup: ${next}`);
  }
}
