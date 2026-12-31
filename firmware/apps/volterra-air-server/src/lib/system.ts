import { execFile as execFileCb } from 'node:child_process';
import { promisify } from 'node:util';

const execFile = promisify(execFileCb);

const SYSTEMCTL_TIMEOUT_MS = 30_000;
const LOGIND_MANAGER = [
  'org.freedesktop.login1',
  '/org/freedesktop/login1',
  'org.freedesktop.login1.Manager',
];
/** Partition 0 with the flag that makes the Pi firmware use the [tryboot] section. */
const TRYBOOT = '0 tryboot';

/**
 * Returns whether the systemctl child was ended by a signal it did not get from the timeout,
 * which happens when the system goes down before systemctl returns.
 * @param {unknown} err - Rejection value of execFile
 * @returns {boolean} - True for an external kill, false for timeouts and exit codes
 */
function wasKilledExternally(err: unknown): boolean {
  if (typeof err !== 'object' || err === null) {
    return false;
  }
  const { signal, killed } = err as { signal?: unknown; killed?: unknown };
  return typeof signal === 'string' && killed !== true;
}

/**
 * Builds a readable message from an execFile rejection, preferring systemctl's stderr.
 * @param {unknown} err - Rejection value of execFile
 * @returns {string} - Error description
 */
function describeError(err: unknown): string {
  if (!(err instanceof Error)) {
    return String(err);
  }
  const { stderr, killed } = err as { stderr?: unknown; killed?: unknown };
  if (killed === true) {
    return `timed out after ${SYSTEMCTL_TIMEOUT_MS} ms`;
  }
  if (typeof stderr === 'string' && stderr.trim() !== '') {
    return stderr.trim();
  }
  return err.message;
}

/**
 * Runs systemctl without a shell or password prompt, authorised by the polkit rule
 * 50-volterra.rules, and kills it after SYSTEMCTL_TIMEOUT_MS.
 * @param {string[]} args - systemctl arguments
 * @returns {Promise<void>} - Resolves when systemctl exits with status 0
 */
async function systemctl(args: string[]): Promise<void> {
  try {
    await execFile('systemctl', ['--no-ask-password', ...args], { timeout: SYSTEMCTL_TIMEOUT_MS });
  } catch (err: unknown) {
    throw new Error(`systemctl ${args.join(' ')} failed: ${describeError(err)}`, { cause: err });
  }
}

/**
 * Requests a reboot or power-off from logind via systemctl. The request counts as accepted
 * when systemctl exits with 0 or is killed by the shutdown itself before it returns.
 * @param {'reboot' | 'poweroff'} verb - systemctl power verb
 * @returns {Promise<void>} - Resolves once the request was accepted
 */
async function requestPowerAction(verb: 'reboot' | 'poweroff'): Promise<void> {
  try {
    await systemctl([verb]);
  } catch (err: unknown) {
    if (err instanceof Error && wasKilledExternally(err.cause)) {
      return;
    }
    throw err;
  }
}

/**
 * Restarts the OwnTone systemd service.
 * @returns {Promise<void>} - Resolves once the restart job finished
 */
export async function restartOwnTone(): Promise<void> {
  await systemctl(['restart', 'owntone.service']);
}

/**
 * Reboots the device.
 * @returns {Promise<void>} - Resolves once logind accepted the request
 */
export async function reboot(): Promise<void> {
  await requestPowerAction('reboot');
}

/**
 * Restarts once into the slot that is not the default. The firmware reads the flag and clears it,
 * any later restart uses the default slot again.
 * @returns {Promise<void>} - Resolves once logind accepted the request
 */
export async function rebootIntoUpdate(): Promise<void> {
  // systemctl --reboot-argument writes the parameter itself and needs root
  await execFile('busctl', ['call', ...LOGIND_MANAGER, 'SetRebootParameter', 's', TRYBOOT], {
    timeout: SYSTEMCTL_TIMEOUT_MS,
  });
  await requestPowerAction('reboot');
}

/**
 * Powers the device off.
 * @returns {Promise<void>} - Resolves once logind accepted the request
 */
export async function shutdown(): Promise<void> {
  await requestPowerAction('poweroff');
}

/**
 * Sets the Wi-Fi country stored in the data directory through a root oneshot unit.
 * @returns {Promise<void>} - Resolves once the kernel has the country
 */
export async function applyWifiCountry(): Promise<void> {
  await systemctl(['start', 'volterra-wifi-country.service']);
}

/**
 * Sets up the SSH account from the request file through a root oneshot unit.
 * @returns {Promise<void>} - Resolves once the account exists, rejects when the unit refused it
 */
export async function applyAccessRequest(): Promise<void> {
  await systemctl(['start', 'volterra-access.service']);
}
