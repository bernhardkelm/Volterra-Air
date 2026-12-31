<script setup lang="ts">
import type { AnimationEntry } from '@volterra/types';
import { computed } from 'vue';
import { useAnimationNameDraft } from '@/composables/useAnimationNameDraft.js';
import { useAnimationsStore } from '@/stores/animations.js';
import VAButton from '@/components/VAButton.vue';
import TestZoneControl from './TestZoneControl.vue';

const props = defineProps<{
  animation: AnimationEntry;
  readonly: boolean;
  previewPlaying: boolean;
  /** Enables the play button, false while there is nothing to cycle through */
  canPreview: boolean;
}>();

const emit = defineEmits<{
  'update:name': [value: string];
  'update:fps': [value: number];
  'toggle-preview': [];
  duplicate: [];
  test: [zoneIndex: number];
}>();

const animationsStore = useAnimationsStore();

const saveFailed = computed(() => animationsStore.saveFailed(props.animation.id));

const nameDraft = useAnimationNameDraft(
  () => props.animation.name,
  (name) => emit('update:name', name),
);
const { draft } = nameDraft;

/**
 * Emits a clamped FPS value; reverts the input when it is empty or not a number.
 * @param {Event} e - Change event from the FPS input
 * @returns {void}
 */
function onFpsChange(e: Event): void {
  const input = e.target as HTMLInputElement;
  const fps = Math.round(Number(input.value));
  if (!input.value || !Number.isFinite(fps)) {
    input.value = String(props.animation.fps);
    return;
  }
  const clamped = Math.min(30, Math.max(1, fps));
  input.value = String(clamped);
  emit('update:fps', clamped);
}
</script>

<template>
  <div class="editor-header">
    <div class="header-title">
      <span class="va-caption header-caption">
        {{ readonly ? 'Built-in Animation' : 'Editing' }}
        <span role="status" class="unsaved">
          <template v-if="saveFailed">
            · <span aria-hidden="true">●</span> Not saved
            <span class="va-visually-hidden">, edit again to retry</span>
          </template>
        </span>
      </span>
      <input
        v-if="!readonly"
        v-model="draft"
        class="name-input"
        maxlength="32"
        aria-label="Animation name"
        @focus="nameDraft.onFocus"
        @blur="nameDraft.onBlur"
        @keydown.enter="($event.target as HTMLInputElement).blur()"
        @keydown.escape="nameDraft.onCancel"
      />
      <span v-else class="name-static">{{ animation.name }}</span>
    </div>

    <div class="header-controls">
      <label class="fps-label va-hit-area">
        <span class="fps-caption">FPS</span>
        <input
          class="fps-input"
          type="number"
          inputmode="numeric"
          :value="animation.fps"
          min="1"
          max="30"
          :disabled="readonly"
          @change="onFpsChange"
        />
      </label>

      <VAButton
        variant="strong"
        :active="previewPlaying"
        :disabled="!canPreview"
        @click="$emit('toggle-preview')"
      >
        <span aria-hidden="true">{{ previewPlaying ? '■' : '▶' }}</span>
        {{ previewPlaying ? 'Stop' : 'Play' }}
      </VAButton>

      <VAButton v-if="readonly" variant="accent" @click="$emit('duplicate')">
        <span aria-hidden="true">⎘</span> Duplicate to edit
      </VAButton>

      <TestZoneControl @test="$emit('test', $event)" />
    </div>
  </div>
</template>

<style scoped>
.editor-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--va-space-3) var(--va-space-4);
  border-bottom: var(--va-border);
  flex-shrink: 0;
  gap: var(--va-space-3);
}

.header-title {
  display: flex;
  flex-direction: column;
  gap: var(--va-space-1);
  min-width: 0;
}

.header-caption {
  line-height: 1;
}

.unsaved {
  color: var(--accent);
}

.name-input,
.name-static {
  font-family: var(--font-main);
  font-size: var(--va-heading-sm-size);
  font-weight: var(--va-heading-sm-weight);
  letter-spacing: var(--va-heading-sm-tracking);
  text-transform: uppercase;
  color: var(--ink);
}

.name-input {
  background: transparent;
  border: none;
  border-bottom: var(--va-border-dim);
  padding: var(--va-space-quarter) 0;
  min-width: 240px;
  line-height: 1.2;
}

.name-input:focus {
  border-bottom-color: var(--ink);
}

.name-static {
  line-height: 1;
}

.header-controls {
  display: flex;
  align-items: center;
  gap: var(--va-control-gap);
  flex-shrink: 0;
}

.fps-label {
  display: flex;
  align-items: center;
  gap: var(--va-control-gap);
}

.fps-caption {
  font-family: var(--font-mono);
  font-size: var(--va-label-sm-size);
  letter-spacing: var(--va-label-tight-tracking);
  text-transform: uppercase;
  color: var(--ink-dim);
}

.fps-input {
  width: 50px;
  height: var(--va-control-h);
  border: var(--va-border-dim);
  padding: 0 var(--va-space-1);
  font-family: var(--font-mono);
  font-size: var(--va-data-size);
  font-weight: var(--va-weight-bold);
  text-align: center;
  color: var(--ink);
  background: transparent;
}

.fps-input:focus {
  border-color: var(--ink);
}

.fps-input:disabled {
  opacity: var(--va-opacity-disabled);
}

@media (max-width: 767px), (max-height: 540px) {
  .editor-header {
    flex-wrap: wrap;
    padding: var(--va-space-2);
    gap: var(--va-space-2);
  }

  .header-title {
    flex: 1 1 100%;
  }

  .header-caption,
  .fps-caption {
    font-size: var(--va-data-size);
  }

  .name-input {
    min-width: 0;
    width: 100%;
  }

  .name-static {
    overflow-wrap: anywhere;
  }

  .header-controls {
    flex: 1 1 100%;
    flex-wrap: wrap;
  }
}

@media (pointer: coarse) {
  .name-input {
    min-height: var(--va-target-touch);
  }
}
</style>
