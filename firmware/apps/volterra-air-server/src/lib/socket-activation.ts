/** First file descriptor systemd passes to a socket-activated service. */
const FIRST_PASSED_FD = 3;

/**
 * Returns the listening socket passed by systemd socket activation and removes the `LISTEN_*`
 * variables, so child processes do not mistake them for their own. Must run before any child
 * process is spawned. Only the first passed socket is used.
 * @returns {number | null} - File descriptor to listen on, or null when no socket was passed
 */
export function takeActivationFd(): number | null {
  const pid = Number(process.env.LISTEN_PID);
  const count = Number(process.env.LISTEN_FDS);
  delete process.env.LISTEN_PID;
  delete process.env.LISTEN_PIDFDID;
  delete process.env.LISTEN_FDS;
  delete process.env.LISTEN_FDNAMES;
  return pid === process.pid && Number.isInteger(count) && count >= 1 ? FIRST_PASSED_FD : null;
}
