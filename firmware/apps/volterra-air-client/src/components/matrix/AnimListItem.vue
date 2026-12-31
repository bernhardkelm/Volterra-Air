<script setup lang="ts">
import type { AnimationEntry, LedFrame } from '@volterra/types';
import { computed } from 'vue';
import { blankFrame } from '@/lib/matrixFrame.js';
import { useAnimationsStore } from '@/stores/animations.js';
import VAButton from '@/components/VAButton.vue';
import LEDGrid from './LEDGrid.vue';

const props = defineProps<{
  animation: AnimationEntry;
  selected: boolean;
  showDelete: boolean;
}>();

defineEmits<{
  select: [];
  duplicate: [];
  delete: [];
}>();

const animationsStore = useAnimationsStore();

const thumbnail = computed<LedFrame>(() => props.animation.frames[0] ?? blankFrame());

const saveFailed = computed(() => animationsStore.saveFailed(props.animation.id));
</script>

<template>
  <div class="anim-item" :class="{ 'anim-item--selected': selected }" @click="$emit('select')">
    <LEDGrid :frame="thumbnail" size="md" />

    <div class="anim-info">
      <button
        type="button"
        class="anim-name"
        :class="{ 'anim-name--selected': selected }"
        :aria-current="selected ? 'true' : undefined"
      >
        {{ animation.name }}
      </button>
      <span class="anim-meta">
        {{ animation.frames.length }}f · {{ animation.fps }}fps
        <span v-if="saveFailed" class="anim-unsaved">· Not saved</span>
      </span>
    </div>

    <div class="anim-actions va-hit-group">
      <VAButton
        size="icon"
        title="Duplicate"
        :aria-label="`Duplicate ${animation.name}`"
        @click.stop="$emit('duplicate')"
      >
        <span aria-hidden="true">⎘</span>
      </VAButton>
      <VAButton
        v-if="showDelete"
        size="icon"
        title="Delete"
        :aria-label="`Delete ${animation.name}`"
        @click.stop="$emit('delete')"
      >
        <span aria-hidden="true">✕</span>
      </VAButton>
    </div>
  </div>
</template>

<style scoped>
.anim-item {
  display: flex;
  align-items: center;
  gap: var(--va-space-1-5);
  padding: var(--va-space-1-5) var(--va-space-3);
  border-bottom: var(--va-border);
  cursor: pointer;
  transition: background-color var(--va-duration-fast) var(--va-ease);
}

.anim-item:hover {
  background: var(--tint-hover);
}

.anim-item--selected {
  background: var(--accent-bg);
}

.anim-item:has(.anim-name:focus-visible) {
  outline: var(--va-focus-ring);
  outline-offset: calc(-1 * var(--va-stroke-thick));
}

.anim-info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--va-space-half);
}

.anim-name {
  max-width: 100%;
  text-align: left;
  font-family: var(--font-main);
  font-size: var(--va-data-size);
  font-weight: var(--va-weight-bold);
  letter-spacing: var(--va-body-tracking);
  color: var(--ink);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  line-height: 1.2;
}

.anim-name:focus-visible {
  outline: none;
}

.anim-name--selected {
  color: var(--accent);
}

.anim-meta {
  font-family: var(--font-mono);
  font-size: var(--va-label-sm-size);
  letter-spacing: var(--va-label-tight-tracking);
  text-transform: uppercase;
  color: var(--ink-dim);
  line-height: 1;
}

.anim-unsaved {
  color: var(--accent);
}

.anim-actions {
  display: flex;
  gap: var(--va-control-gap);
  opacity: 0;
  transition: opacity var(--va-duration-fast) var(--va-ease);
}

.anim-item:hover .anim-actions,
.anim-item:focus-within .anim-actions,
.anim-item--selected .anim-actions {
  opacity: 1;
}

@media (max-width: 767px), (max-height: 540px) {
  .anim-item {
    padding: var(--va-space-1) var(--va-space-2);
  }

  .anim-actions {
    opacity: 1;
  }

  .anim-meta {
    font-size: var(--va-data-size);
    letter-spacing: var(--va-label-compact-tracking);
  }
}

@media (pointer: coarse) {
  .anim-actions {
    opacity: 1;
  }

  .anim-name {
    width: 100%;
    min-height: var(--va-target-touch);
  }
}
</style>
