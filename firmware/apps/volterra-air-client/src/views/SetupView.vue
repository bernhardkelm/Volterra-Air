<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import type { WifiFailureReason } from '@volterra/types';
import { ROUTE_NAME } from '@/router/routeNames.js';
import { useDeviceHandover } from '@/composables/useDeviceHandover.js';
import { useWifiSetup } from '@/composables/useWifiSetup.js';
import ViewHeader from '@/components/ViewHeader.vue';
import SetupForm from '@/components/setup/SetupForm.vue';
import SetupMessage from '@/components/setup/SetupMessage.vue';

const FAILURE_TEXT: Readonly<Record<WifiFailureReason, string>> = {
  'wrong-password': 'The password is wrong.',
  'not-found': 'The network was not found. Check its name and the distance to the router.',
  'no-address': 'The network gave no address. Check the router.',
  timeout:
    'The network did not answer in time. Move the device closer to the router and try again.',
  failed: 'The connection failed. Try again.',
};

const { state, reachable, succeeded, connect } = useWifiSetup();
const contentRef = ref<HTMLElement | null>(null);

const screen = computed(() => {
  if (succeeded.value) {
    return 'connected';
  }
  return state.value?.phase ?? (reachable.value ? 'loading' : 'unreachable');
});
const failure = computed(() => state.value?.failure ?? null);
const access = computed(() => state.value?.access ?? null);
const deviceUrl = computed(() => `http://${state.value?.deviceHost ?? 'volterra.local'}`);

/** The hotspot is closed: it went away while connecting, or the device ended the setup */
const hasLeft = computed(
  () =>
    (!reachable.value && (screen.value === 'connecting' || screen.value === 'connected')) ||
    (succeeded.value && state.value?.phase === 'inactive'),
);

useDeviceHandover(deviceUrl, hasLeft);

watch(screen, async (_next, previous) => {
  if (previous === 'loading') {
    return;
  }
  await nextTick();
  contentRef.value?.focus();
});
</script>

<template>
  <main class="setup-view">
    <ViewHeader caption="Volterra Air" title="Wi-Fi Setup" />
    <div ref="contentRef" class="setup-content" tabindex="-1" aria-live="polite">
      <SetupMessage v-if="screen === 'loading'" title="Loading…" busy />

      <SetupMessage v-else-if="screen === 'unreachable'" title="Device not reachable">
        <p>Check that this phone is connected to the Wi-Fi “Volterra Setup”.</p>
      </SetupMessage>

      <SetupMessage v-else-if="screen === 'starting'" title="Looking for networks…" busy />

      <SetupMessage v-else-if="screen === 'connecting'" title="Connecting…" busy>
        <p>
          This takes about 20 seconds and this page may close. Your phone returns to your own Wi-Fi,
          then open <a class="device-link" :href="deviceUrl">{{ deviceUrl }}</a>
        </p>
        <p>
          Did it not work? Join “Volterra Setup” again with the same code, the page then shows the
          reason.
        </p>
      </SetupMessage>

      <SetupMessage v-else-if="screen === 'connected'" title="Connected">
        <p>One more step: set up your zones. Your phone has to be in your own Wi-Fi for that.</p>
        <p>
          <a class="open-link" :href="deviceUrl">Open {{ deviceUrl }}</a>
        </p>
      </SetupMessage>

      <SetupMessage v-else-if="screen === 'inactive'" title="Setup mode is off">
        <p>Hold the main knob for 5 seconds to change the Wi-Fi.</p>
        <p>
          <RouterLink class="home-link" :to="{ name: ROUTE_NAME.ZONES }"
            >Open Volterra Air</RouterLink
          >
        </p>
      </SetupMessage>

      <p v-if="access" class="banner" :class="{ 'banner--bad': !access.ok }">
        {{
          access.ok
            ? `SSH login for ${access.userName} is ready.`
            : `SSH login for ${access.userName} could not be set up.`
        }}
      </p>
      <template v-if="screen === 'hotspot'">
        <p v-if="failure" class="banner banner--bad" role="alert">
          <strong>Not connected to {{ failure.networkName }}.</strong>
          {{ FAILURE_TEXT[failure.reason] }}
        </p>
        <p v-if="!reachable" class="banner banner--bad" role="alert">
          Device not reachable. Check that this phone is connected to “Volterra Setup”.
        </p>
      </template>
      <!-- kept while connecting, the input is still there after a failed attempt -->
      <SetupForm
        v-if="state && (screen === 'hotspot' || screen === 'connecting')"
        v-show="screen === 'hotspot'"
        :state="state"
        :device-url="deviceUrl"
        :submit="connect"
      />
    </div>
  </main>
</template>

<style scoped>
.setup-view {
  flex: 1;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
}

.setup-content {
  width: 100%;
  max-width: calc(var(--va-space-unit) * 70);
  margin: 0 auto;
}

/* focus target for the change between the steps, not an operable element */
.setup-content:focus {
  outline: none;
}

.banner {
  margin: var(--va-space-2);
  padding: var(--va-space-1-5);
  border: var(--va-border-dim);
  overflow-wrap: anywhere;
}

.banner--bad {
  border: var(--va-border-accent);
  color: var(--accent);
}

.device-link {
  color: var(--accent);
}

.open-link {
  display: inline-flex;
  align-items: center;
  min-height: var(--va-target-touch);
  padding: 0 var(--va-control-pad-x);
  border: var(--va-border-accent);
  background: var(--accent-bg);
  color: var(--accent);
  text-decoration: none;
}

.home-link {
  display: inline-flex;
  align-items: center;
  min-height: var(--va-target-touch);
  color: var(--accent);
}
</style>
