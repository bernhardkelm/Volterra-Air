<script setup lang="ts">
import { RouterLink } from 'vue-router';
import { ROUTE_NAME } from '@/router/routeNames.js';

const tabs = [
  { label: 'Zones', route: ROUTE_NAME.ZONES },
  { label: 'Routing', route: ROUTE_NAME.ROUTING },
  { label: 'LED Matrix', route: ROUTE_NAME.MATRIX },
  { label: 'Settings', route: ROUTE_NAME.SETTINGS },
] as const;
</script>

<template>
  <nav class="nav-tabs">
    <RouterLink
      v-for="tab in tabs"
      :key="tab.route"
      :to="{ name: tab.route }"
      class="tab"
      active-class="tab--active"
      exact-active-class="tab--active"
    >
      {{ tab.label }}
    </RouterLink>
  </nav>
</template>

<style scoped>
.nav-tabs {
  display: flex;
  align-items: stretch;
  height: var(--va-nav-h);
  padding: 0 var(--va-space-5);
  border-bottom: var(--va-border);
  gap: var(--va-space-4);
  flex-shrink: 0;
}

.tab {
  display: flex;
  align-items: center;
  font-family: var(--font-mono);
  font-size: var(--va-label-size);
  letter-spacing: var(--va-label-tracking);
  text-transform: uppercase;
  color: var(--ink-dim);
  text-decoration: none;
  border-bottom: var(--va-stroke-thick) solid transparent;
  transition: var(--va-transition-colors);
  padding-bottom: 1px;
}

.tab:hover {
  color: var(--ink);
}

.tab--active {
  color: var(--ink);
  border-bottom-color: var(--accent);
}

@media (max-width: 767px) {
  .nav-tabs {
    padding: 0 var(--va-space-1);
    gap: var(--va-space-1);
  }
  .tab {
    letter-spacing: var(--va-label-compact-tracking);
  }
}
</style>
