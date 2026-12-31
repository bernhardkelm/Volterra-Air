<script setup lang="ts">
const { busy = false } = defineProps<{
  title: string;
  /** Adds a running bar */
  busy?: boolean;
}>();
</script>

<template>
  <section class="setup-message">
    <h2 class="message-title">{{ title }}</h2>
    <div v-if="busy" class="busy" aria-hidden="true"><span class="busy-bar" /></div>
    <div class="message-body"><slot /></div>
  </section>
</template>

<style scoped>
.setup-message {
  display: flex;
  flex-direction: column;
  gap: var(--va-space-2);
  padding: var(--va-space-3) var(--va-space-2);
}

.message-title {
  font-size: var(--va-heading-sm-size);
  font-weight: var(--va-heading-sm-weight);
  letter-spacing: var(--va-heading-sm-tracking);
  line-height: 1.2;
  overflow-wrap: anywhere;
}

.message-body {
  display: flex;
  flex-direction: column;
  gap: var(--va-space-1-5);
  color: var(--ink-mid);
  overflow-wrap: anywhere;
}

.busy {
  height: var(--va-stroke-thick);
  overflow: hidden;
  background: var(--rule);
}

.busy-bar {
  display: block;
  width: 25%;
  height: 100%;
  background: var(--accent);
  animation: slide calc(var(--va-duration-spin) * 2) var(--va-ease-linear) infinite;
}

@keyframes slide {
  from {
    transform: translateX(-100%);
  }

  to {
    transform: translateX(400%);
  }
}

@media (prefers-reduced-motion: reduce) {
  .busy-bar {
    width: 100%;
    animation: none;
  }
}
</style>
