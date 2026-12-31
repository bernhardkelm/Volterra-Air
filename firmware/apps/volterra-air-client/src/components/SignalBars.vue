<script setup lang="ts">
const BARS = 4;

defineProps<{
  /** Strength in percent (0 to 100) */
  signal: number;
}>();
</script>

<template>
  <span class="signal-bars">
    <span class="va-visually-hidden">Signal {{ signal }} %</span>
    <span
      v-for="bar in BARS"
      :key="bar"
      class="bar"
      :class="[`bar--${bar}`, { 'bar--on': signal > ((bar - 1) * 100) / BARS }]"
      aria-hidden="true"
    />
  </span>
</template>

<style scoped>
.signal-bars {
  display: inline-flex;
  align-items: flex-end;
  gap: var(--va-space-quarter);
  height: var(--va-space-2);
}

.bar {
  width: var(--va-fill-bar-w);
  background: var(--rule);
}

.bar--1 {
  height: 25%;
}

.bar--2 {
  height: 50%;
}

.bar--3 {
  height: 75%;
}

.bar--4 {
  height: 100%;
}

.bar--on {
  background: var(--ink);
}
</style>
