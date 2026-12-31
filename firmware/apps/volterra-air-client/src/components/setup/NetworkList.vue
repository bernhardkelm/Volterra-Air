<script setup lang="ts">
import type { WifiNetwork, WifiSecurity } from '@volterra/types';
import { HIDDEN_NETWORK } from '@/lib/setupForm.js';
import SignalBars from '@/components/SignalBars.vue';

const SECURITY_LABEL: Readonly<Record<WifiSecurity, string>> = {
  open: 'Open',
  wpa: 'Secured',
  wpa3: 'Secured',
  unsupported: 'Not supported',
};

defineProps<{ networks: readonly WifiNetwork[] }>();

/** Id of the chosen network or HIDDEN_NETWORK */
defineEmits<{ choose: [networkId: string] }>();
</script>

<template>
  <ul class="network-list">
    <li v-if="networks.length === 0" class="list-empty">No networks found</li>
    <li v-for="network in networks" :key="network.id">
      <button
        type="button"
        class="network"
        :disabled="network.security === 'unsupported'"
        @click="$emit('choose', network.id)"
      >
        <span class="network-name">{{ network.name }}</span>
        <span class="network-security">{{ SECURITY_LABEL[network.security] }}</span>
        <SignalBars :signal="network.signal" />
        <span class="chevron" aria-hidden="true">›</span>
      </button>
    </li>
    <li>
      <button type="button" class="network" @click="$emit('choose', HIDDEN_NETWORK)">
        <span class="network-name">Other network…</span>
        <span class="chevron" aria-hidden="true">›</span>
      </button>
    </li>
  </ul>
</template>

<style scoped>
.network-list {
  margin: 0;
  padding: 0;
  list-style: none;
}

.list-empty {
  padding: var(--va-space-2);
  border-bottom: var(--va-border);
  color: var(--ink-mid);
}

.network {
  display: flex;
  align-items: center;
  gap: var(--va-space-1-5);
  width: 100%;
  min-height: var(--va-target-touch);
  padding: var(--va-space-1) var(--va-space-2);
  border: none;
  border-bottom: var(--va-border);
  background: transparent;
  color: var(--ink);
  text-align: left;
  cursor: pointer;
}

.network:active:not(:disabled) {
  background: var(--accent-bg);
  color: var(--accent);
}

.network:disabled {
  opacity: var(--va-opacity-disabled);
  cursor: default;
}

/* inset, the list spans the full width of a phone */
.network:focus-visible {
  outline-offset: calc(-1 * var(--va-stroke-thick));
}

.network-name {
  flex: 1;
  min-width: 0;
  font-size: var(--va-title-size);
  font-weight: var(--va-weight-semibold);
  overflow-wrap: anywhere;
}

.network-security {
  font-family: var(--font-mono);
  font-size: var(--va-label-size);
  letter-spacing: var(--va-label-compact-tracking);
  text-transform: uppercase;
  color: var(--ink-mid);
}

.chevron {
  color: var(--ink-mid);
}
</style>
