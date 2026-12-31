<script setup lang="ts">
import { RouterView, useRoute } from 'vue-router';
import AppShell from '@/components/shell/AppShell.vue';

const route = useRoute();
</script>

<template>
  <!-- nothing matches before the first navigation, the shell must not connect for the setup page -->
  <template v-if="route.matched.length > 0">
    <RouterView v-if="route.meta.standalone" />
    <AppShell v-else />
  </template>
</template>
