<script setup lang="ts">
import VAButton from '@/components/VAButton.vue';

defineProps<{
  muted: boolean;
  disabled?: boolean;
  /** Accessible name, overrides the visible Mute/Muted text */
  label?: string;
}>();
defineEmits<{ toggle: [] }>();
</script>

<template>
  <VAButton
    class="mute-btn"
    :active="muted"
    :disabled="disabled"
    :aria-pressed="muted"
    :aria-label="label"
    @click="$emit('toggle')"
  >
    {{ muted ? 'Muted' : 'Mute' }}
  </VAButton>
</template>

<style scoped>
.mute-btn {
  align-self: flex-start;
}
</style>
