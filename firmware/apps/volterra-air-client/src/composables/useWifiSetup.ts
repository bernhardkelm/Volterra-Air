import { onBeforeUnmount, onMounted, readonly, ref, shallowRef } from 'vue';
import type { Ref } from 'vue';
import type { WifiConnectRequest, WifiSetupState } from '@volterra/types';
import { apiJson } from '@/lib/api.js';

const POLL_MS = 1000;
const POLL_TIMEOUT_MS = 4000;

/**
 * Follows the setup mode of the device while the calling component is mounted. It polls, the
 * phone leaves and joins the hotspot in between and the last known state stays visible.
 *
 * @returns {{ state: Readonly<Ref<WifiSetupState | null>>, reachable: Readonly<Ref<boolean>>, succeeded: Readonly<Ref<boolean>>, connect: (request: WifiConnectRequest) => Promise<void> }} - Setup state and the submit action
 */
export function useWifiSetup(): {
  state: Readonly<Ref<WifiSetupState | null>>;
  reachable: Readonly<Ref<boolean>>;
  succeeded: Readonly<Ref<boolean>>;
  connect: (request: WifiConnectRequest) => Promise<void>;
} {
  const state = shallowRef<WifiSetupState | null>(null);
  const reachable = ref(true);
  /** Setup mode ends seconds after the success, the page keeps showing it */
  const succeeded = ref(false);
  let timer: ReturnType<typeof setTimeout> | null = null;
  let active = false;
  // counts applied answers, a poll that was overtaken by a submit is dropped
  let revision = 0;

  /**
   * Takes over an answer of the server.
   *
   * @param {WifiSetupState} next - Latest state
   * @returns {void}
   */
  function apply(next: WifiSetupState): void {
    revision++;
    // an equal answer must not redraw the form while somebody fills it in
    if (JSON.stringify(next) !== JSON.stringify(state.value)) {
      state.value = next;
    }
    reachable.value = true;
    if (next.phase === 'connected') {
      succeeded.value = true;
    } else if (next.phase !== 'inactive') {
      succeeded.value = false;
    }
  }

  /**
   * Reads the state once and schedules the next reading.
   *
   * @returns {Promise<void>} - Resolves after the reading, never rejects
   */
  async function poll(): Promise<void> {
    const before = revision;
    try {
      const next = await apiJson<WifiSetupState>('/wifi/setup', { timeoutMs: POLL_TIMEOUT_MS });
      if (revision === before) {
        apply(next);
      }
    } catch {
      reachable.value = false;
    }
    if (active) {
      timer = setTimeout(() => {
        void poll();
      }, POLL_MS);
    }
  }

  /**
   * Submits the form. The device answers before it closes the hotspot.
   *
   * @param {WifiConnectRequest} request - Network, country and optional SSH login
   * @returns {Promise<void>} - Resolves once accepted, rejects with an ApiError otherwise
   */
  async function connect(request: WifiConnectRequest): Promise<void> {
    apply(await apiJson<WifiSetupState>('/wifi/setup/connect', { method: 'POST', body: request }));
  }

  onMounted(() => {
    active = true;
    void poll();
  });

  onBeforeUnmount(() => {
    active = false;
    if (timer !== null) {
      clearTimeout(timer);
    }
  });

  return {
    state: readonly(state) as Readonly<Ref<WifiSetupState | null>>,
    reachable: readonly(reachable),
    succeeded: readonly(succeeded),
    connect,
  };
}
