<script setup lang="ts">
defineProps<{ on: boolean }>();
</script>

<template>
  <span class="assign-check" :class="{ 'assign-check--on': on }" aria-hidden="true">
    <svg v-if="on" viewBox="0 0 22 22" width="12" height="12">
      <polyline
        points="4,11 9,16 18,6"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
        stroke-linecap="round"
        stroke-linejoin="round"
      />
    </svg>
  </span>
</template>

<style scoped>
.assign-check {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  border: var(--va-stroke-thick) solid var(--ink-dim);
  background: transparent;
  color: var(--on-accent);
  display: flex;
  align-items: center;
  justify-content: center;
  transition:
    border-color var(--va-duration-fast) var(--va-ease),
    background-color var(--va-duration-fast) var(--va-ease);
}

.assign-check--on {
  border-color: var(--accent);
  background: var(--accent);
}
</style>
