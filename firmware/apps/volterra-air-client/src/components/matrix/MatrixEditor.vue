<script setup lang="ts">
import type { AnimationEntry, LedFrame } from '@volterra/types';
import { computed, watch } from 'vue';
import { useFrameEditing } from '@/composables/useFrameEditing.js';
import { useFramePreview } from '@/composables/useFramePreview.js';
import EditorHeader from './EditorHeader.vue';
import FrameTools from './FrameTools.vue';
import FrameStrip from './FrameStrip.vue';
import LEDGrid from './LEDGrid.vue';

const props = defineProps<{
  animation: AnimationEntry | null;
}>();

const emit = defineEmits<{
  'update:name': [value: string];
  'update:fps': [value: number];
  'update:frames': [frames: LedFrame[]];
  duplicate: [];
  test: [zoneIndex: number];
}>();

const readonly = computed(() => props.animation?.kind === 'predefined');

const editing = useFrameEditing(
  () => props.animation,
  (frames) => emit('update:frames', frames),
);
const { frames, activeIndex } = editing;

const preview = useFramePreview(frames, () => props.animation?.fps ?? 6);
const { playing } = preview;

watch(() => props.animation?.id, preview.stop);

const shownFrame = computed<LedFrame | null>(
  () => frames.value[playing.value ? preview.frameIndex.value : activeIndex.value] ?? null,
);

/**
 * Toggles a cell of the active frame unless the editor is read-only or previewing.
 * @param {number} r - Row index
 * @param {number} c - Column index
 * @returns {void}
 */
function onCellToggle(r: number, c: number): void {
  if (!playing.value && !readonly.value) {
    editing.toggleCell(r, c);
  }
}

const captionText = computed(() => {
  if (playing.value) {
    return `Preview · Frame ${preview.frameIndex.value + 1} / ${frames.value.length}`;
  }
  if (readonly.value) {
    return 'Read-only · duplicate to edit';
  }
  return `Frame ${activeIndex.value + 1} / ${frames.value.length} · click or drag to paint`;
});
</script>

<template>
  <div v-if="animation" class="editor">
    <EditorHeader
      :animation="animation"
      :readonly="readonly"
      :preview-playing="playing"
      :can-preview="frames.length >= 2"
      @update:name="$emit('update:name', $event)"
      @update:fps="$emit('update:fps', $event)"
      @toggle-preview="preview.toggle"
      @duplicate="$emit('duplicate')"
      @test="$emit('test', $event)"
    />

    <div class="editor-body">
      <div class="editor-center">
        <LEDGrid
          v-if="shownFrame"
          :frame="shownFrame"
          size="lg"
          :editable="!readonly && !playing"
          @toggle="onCellToggle"
        />
        <span class="editor-caption">{{ captionText }}</span>
      </div>

      <FrameTools
        v-if="!readonly && !playing"
        @clear="editing.clearFrame"
        @fill="editing.fillFrame"
        @invert="editing.invertFrame"
        @duplicate="editing.duplicateFrame"
        @add="editing.addFrame"
      />
    </div>

    <FrameStrip
      :frames="frames"
      :current-index="activeIndex"
      :readonly="readonly || playing"
      @select="activeIndex = $event"
      @add="editing.addFrame"
      @duplicate="editing.duplicateFrame"
      @remove="editing.removeFrame"
      @reorder="editing.reorderFrames"
    />
  </div>

  <div v-else class="editor-empty">
    <span>Select an animation from the library</span>
  </div>
</template>

<style scoped>
.editor {
  flex: 1;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  min-width: 0;
}

.editor-body {
  flex: 1;
  display: flex;
  flex-direction: row;
  overflow: hidden;
  min-height: 0;
}

.editor-center {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: var(--va-space-4);
  gap: var(--va-space-3);
  overflow: auto;
}

.editor-caption {
  font-family: var(--font-mono);
  font-size: var(--va-label-sm-size);
  letter-spacing: var(--va-label-tight-tracking);
  text-transform: uppercase;
  color: var(--ink-dim);
}

.editor-empty {
  flex: 1;
  display: flex;
  align-items: center;
  justify-content: center;
  font-family: var(--font-mono);
  font-size: var(--va-label-size);
  letter-spacing: var(--va-label-tracking);
  text-transform: uppercase;
  color: var(--ink-dim);
}

@media (max-width: 767px), (max-height: 540px) {
  .editor,
  .editor-body,
  .editor-center {
    flex: none;
    overflow: visible;
  }

  .editor-body {
    flex-direction: column;
  }

  .editor-center {
    padding: var(--va-space-2);
    gap: var(--va-space-1-5);
  }

  .editor-caption {
    font-size: var(--va-data-size);
    letter-spacing: var(--va-label-compact-tracking);
    text-align: center;
  }

  .editor-empty {
    flex: none;
    padding: var(--va-space-5) var(--va-space-2);
    font-size: var(--va-data-size);
    text-align: center;
  }
}
</style>
