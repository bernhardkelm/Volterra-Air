<script setup lang="ts">
import { computed } from 'vue';
import { useConnectionStore } from '@/stores/connection.js';
import { useZonesStore } from '@/stores/zones.js';
import VAButton from '@/components/VAButton.vue';

const connection = useConnectionStore();
const zonesStore = useZonesStore();

const isPlaying = computed(() => zonesStore.activeZoneCount > 0);

const stateLabel = computed(() => {
  if (!zonesStore.masterEnabled) {
    return 'Disabled';
  }
  if (zonesStore.activeZoneCount === 0) {
    return 'No zones';
  }
  return 'Active';
});

/**
 * Toggles the master enabled state (global play / stop).
 * @returns {void}
 */
function toggleMaster(): void {
  zonesStore.setMasterEnabled(!zonesStore.masterEnabled);
}
</script>

<template>
  <header class="app-header">
    <div class="header-left">
      <div class="wordmark">VOLTERRA AIR</div>
      <div class="sub-label">MULTIROOM</div>
    </div>

    <div class="header-center">
      <span class="status-dot" :class="{ active: isPlaying }" aria-hidden="true" />
      <span class="status-text">{{ stateLabel }}</span>
      <span class="zone-count"
        >{{ zonesStore.activeZoneCount }}
        {{ zonesStore.activeZoneCount === 1 ? 'ZONE' : 'ZONES' }} ACTIVE</span
      >
    </div>

    <div class="header-right">
      <VAButton
        variant="strong"
        :active="zonesStore.masterEnabled"
        :disabled="!connection.connected"
        @click="toggleMaster"
      >
        <span aria-hidden="true">{{ zonesStore.masterEnabled ? '■' : '▶' }}</span>
        {{ zonesStore.masterEnabled ? 'Stop' : 'Play' }}
      </VAButton>
    </div>
  </header>
</template>

<style scoped>
.app-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: var(--va-header-h);
  padding: 0 var(--va-space-5);
  border-bottom: var(--va-border);
  flex-shrink: 0;
}

.header-left {
  display: flex;
  flex-direction: column;
  gap: var(--va-space-half);
}

.wordmark {
  font-family: var(--font-main);
  font-size: var(--va-wordmark-size);
  font-weight: var(--va-wordmark-weight);
  letter-spacing: var(--va-wordmark-tracking);
  text-transform: uppercase;
  color: var(--ink);
  line-height: 1;
}

.sub-label {
  font-family: var(--font-mono);
  font-size: var(--va-label-sm-size);
  letter-spacing: var(--va-label-tight-tracking);
  text-transform: uppercase;
  color: var(--accent);
  line-height: 1;
}

.header-center {
  display: flex;
  align-items: center;
  gap: var(--va-space-1);
}

.status-dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--ink-dim);
  flex-shrink: 0;
}

.status-dot.active {
  background: var(--accent);
}

.status-text,
.zone-count {
  font-family: var(--font-mono);
  font-size: var(--va-label-size);
  letter-spacing: var(--va-label-tight-tracking);
  text-transform: uppercase;
  color: var(--ink-mid);
}

.zone-count {
  color: var(--ink-dim);
}

.header-right {
  display: flex;
  align-items: center;
  gap: var(--va-control-gap);
}

@media (max-width: 767px) {
  .app-header {
    height: var(--va-header-h-mob);
    padding: 0 var(--va-space-2);
  }
  .header-center {
    display: none;
  }
}
</style>
