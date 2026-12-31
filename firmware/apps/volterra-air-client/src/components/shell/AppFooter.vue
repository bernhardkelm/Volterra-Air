<script setup lang="ts">
import { computed } from 'vue';
import { useConnectionStore } from '@/stores/connection.js';
import { useSystemStore } from '@/stores/system.js';

const connection = useConnectionStore();
const systemStore = useSystemStore();

/** Version of the system image, outside of it the one of the client */
const appVersion = computed(() => systemStore.status?.imageVersion ?? __APP_VERSION__);

const connectionLabel = computed(() => {
  if (!connection.connected) {
    return 'Disconnected';
  }
  const owntone = systemStore.status?.owntone.connected
    ? 'OwnTone · Connected'
    : 'OwnTone · Disconnected';
  return `AirPlay 2 · RAOP/2 · ${owntone}`;
});

const uptimeLabel = computed(() => {
  if (!systemStore.status) {
    return '';
  }
  const s = systemStore.status.uptime;
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  return [h, m, sec].map((v) => String(v).padStart(2, '0')).join(':');
});
</script>

<template>
  <footer class="app-footer">
    <div class="footer-left">
      <span
        :class="[
          'conn-indicator',
          connection.connected ? 'conn-indicator--on' : 'conn-indicator--off',
        ]"
        aria-hidden="true"
      />
      <span class="conn-label">{{ connectionLabel }}</span>
      <span v-if="uptimeLabel" class="uptime">· {{ uptimeLabel }}</span>
      <span v-if="connection.lastError" class="footer-error">
        <button
          type="button"
          class="footer-error-dismiss va-hit-area"
          aria-label="Dismiss error"
          @click="connection.clearError()"
        >
          <span aria-hidden="true">✕</span>
        </button>
        <span class="footer-error-text" role="alert">{{ connection.lastError }}</span>
      </span>
    </div>
    <div class="footer-right">v{{ appVersion }}</div>
  </footer>
</template>

<style scoped>
.app-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  height: var(--va-footer-h);
  padding: 0 var(--va-space-5);
  border-top: var(--va-border);
  flex-shrink: 0;
}

.footer-left,
.footer-right {
  font-family: var(--font-mono);
  font-size: var(--va-label-sm-size);
  letter-spacing: var(--va-label-tight-tracking);
  text-transform: uppercase;
  color: var(--ink-dim);
  display: flex;
  align-items: center;
  gap: var(--va-space-1);
}

.conn-indicator {
  width: 5px;
  height: 5px;
  border-radius: 50%;
  flex-shrink: 0;
}

.conn-indicator--on {
  background: var(--accent);
}

.conn-indicator--off {
  background: var(--ink-dim);
}

.footer-left {
  min-width: 0;
}

.footer-error {
  display: flex;
  align-items: center;
  min-width: 0;
  color: var(--accent);
}

.footer-error-dismiss {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  width: var(--va-control-icon);
  height: var(--va-control-icon);
  font: inherit;
  letter-spacing: inherit;
  text-transform: inherit;
  color: inherit;
}

.footer-error-text {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  min-width: 0;
}

@media (max-width: 767px) {
  .app-footer {
    padding: 0 var(--va-space-2);
  }
  .conn-label {
    display: none;
  }
  .uptime {
    display: none;
  }
}
</style>
