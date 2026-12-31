<script setup lang="ts">
import { watch } from 'vue';
import { RouterView, useRouter } from 'vue-router';
import { useServerSync } from '@/composables/useServerSync.js';
import { ROUTE_NAME } from '@/router/routeNames.js';
import { useConnectionStore } from '@/stores/connection.js';
import AppHeader from '@/components/shell/AppHeader.vue';
import NavTabs from '@/components/shell/NavTabs.vue';
import UpdateNotice from '@/components/shell/UpdateNotice.vue';
import AppFooter from '@/components/shell/AppFooter.vue';

const router = useRouter();
const connection = useConnectionStore();

useServerSync();

// a new or reset device has no zones, nothing in the shell is usable without them
watch(
  () => connection.appState?.zonesReady,
  (ready) => {
    if (ready === false) {
      void router.replace({ name: ROUTE_NAME.ZONE_SETUP });
    }
  },
  { immediate: true },
);
</script>

<template>
  <AppHeader />
  <NavTabs />
  <UpdateNotice />
  <main class="app-main">
    <RouterView />
  </main>
  <AppFooter />
</template>

<style scoped>
.app-main {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-height: 0;
}
</style>
