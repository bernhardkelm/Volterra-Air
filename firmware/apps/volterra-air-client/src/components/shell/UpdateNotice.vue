<script setup lang="ts">
import { computed } from 'vue';
import { RouterLink, useRoute } from 'vue-router';
import { useUpdateNotice } from '@/composables/useUpdateNotice.js';
import { ROUTE_NAME } from '@/router/routeNames.js';
import VAButton from '@/components/VAButton.vue';

const route = useRoute();
const { version, dismiss } = useUpdateNotice();

/** The settings already show the update themselves */
const visible = computed(() => version.value !== null && route.name !== ROUTE_NAME.SETTINGS);
</script>

<template>
  <!-- always there, screen readers only announce changes inside an existing region -->
  <div role="status">
    <div v-if="visible" class="notice">
      <p>
        Version {{ version }} is available.
        <RouterLink :to="{ name: ROUTE_NAME.SETTINGS }">Open Settings</RouterLink>
      </p>
      <VAButton @click="dismiss()">Later</VAButton>
    </div>
  </div>
</template>

<style scoped>
.notice {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--va-space-2);
  min-height: var(--va-target-touch);
  padding: var(--va-space-1) var(--va-page-pad-x);
  border-bottom: var(--va-border);
  background: var(--accent-bg);
}

.notice a {
  color: var(--ink);
}
</style>
