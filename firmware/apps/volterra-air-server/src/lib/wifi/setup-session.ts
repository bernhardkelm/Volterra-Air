import type { SetupSubmission } from './connect-request.js';

/** Why a setup session ended without a new network. */
export type EndReason = 'cancelled' | 'ethernet' | 'idle' | 'shutdown';

/** Rejection used when a session is ended from outside. */
export class SessionEnded extends Error {
  readonly reason: EndReason;

  /**
   * Creates the rejection.
   *
   * @param {EndReason} reason - Why the session ended
   */
  constructor(reason: EndReason) {
    super(`Setup ended: ${reason}`);
    this.name = 'SessionEnded';
    this.reason = reason;
  }
}

/** One stay in setup mode: its hotspot code, its end signal and the form it waits for. */
export class SetupSession {
  readonly code: string;
  /** Result of ending a session that may not be interrupted right now, null while it goes on */
  pendingEnd: EndReason | null = null;
  private readonly controller = new AbortController();
  private deliver: ((submission: SetupSubmission) => void) | null = null;

  /**
   * Stores the hotspot code, it stays the same for the whole session.
   *
   * @param {string} code - Hotspot password
   */
  constructor(code: string) {
    this.code = code;
  }

  /**
   * Returns the signal that aborts with a SessionEnded when the session is ended.
   *
   * @returns {AbortSignal} - Signal for every step of the session
   */
  get signal(): AbortSignal {
    return this.controller.signal;
  }

  /**
   * Ends the session at once.
   *
   * @param {EndReason} reason - Why it ends
   * @returns {void}
   */
  end(reason: EndReason): void {
    this.controller.abort(new SessionEnded(reason));
  }

  /**
   * Hands a validated form to the waiting session.
   *
   * @param {SetupSubmission} submission - Validated form
   * @returns {boolean} - False when the session is not waiting for one
   */
  submit(submission: SetupSubmission): boolean {
    const { deliver } = this;
    this.deliver = null;
    deliver?.(submission);
    return deliver !== null;
  }

  /**
   * Waits for the form.
   *
   * @returns {Promise<SetupSubmission>} - Validated form, rejects when the session is ended
   */
  waitForSubmission(): Promise<SetupSubmission> {
    return new Promise((resolve, reject) => {
      const { signal } = this;
      const onAbort = (): void => {
        this.deliver = null;
        reject(signal.reason as SessionEnded);
      };
      if (signal.aborted) {
        onAbort();
        return;
      }
      signal.addEventListener('abort', onAbort, { once: true });
      this.deliver = (submission) => {
        signal.removeEventListener('abort', onAbort);
        resolve(submission);
      };
    });
  }
}
