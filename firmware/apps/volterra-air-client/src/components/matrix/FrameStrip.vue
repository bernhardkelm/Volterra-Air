<script setup lang="ts">
import type { LedFrame } from '@volterra/types';
import { nextTick, ref } from 'vue';
import VAButton from '@/components/VAButton.vue';
import LEDGrid from './LEDGrid.vue';

const props = defineProps<{
  frames: LedFrame[];
  currentIndex: number;
  /** Hides add/remove/move controls and disables drag reordering */
  readonly: boolean;
}>();

const emit = defineEmits<{
  select: [index: number];
  add: [];
  duplicate: [];
  remove: [index: number];
  reorder: [from: number, to: number];
}>();

const stripRef = ref<HTMLElement | null>(null);
let dragFrom: number | null = null;

/**
 * Returns a zero-padded frame label (e.g. F01, F12).
 * @param {number} i - Frame index (0-based)
 * @returns {string} - Label string
 */
function frameLabel(i: number): string {
  return 'F' + String(i + 1).padStart(2, '0');
}

/**
 * Records the drag source index when a frame card drag starts. Sets drag data because
 * Firefox does not start a drag without it.
 * @param {DragEvent} e - Drag start event
 * @param {number} i - Source frame index
 * @returns {void}
 */
function onDragStart(e: DragEvent, i: number): void {
  dragFrom = i;
  if (e.dataTransfer) {
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('text/plain', String(i));
  }
}

/**
 * Emits a reorder event when a dragged frame is dropped onto a different position.
 * @param {number} i - Destination frame index
 * @returns {void}
 */
function onDrop(i: number): void {
  if (dragFrom !== null && dragFrom !== i) {
    emit('reorder', dragFrom, i);
  }
  dragFrom = null;
}

/**
 * Focuses a control of a frame card, or its select button when that control is missing or disabled.
 * @param {number} i - Frame index of the card
 * @param {string} selector - Selector of the control inside the card
 * @returns {void}
 */
function focusCard(i: number, selector: string): void {
  const card = stripRef.value?.querySelector<HTMLElement>(`.frame-card[data-index="${i}"]`);
  const target = card?.querySelector<HTMLButtonElement>(selector);
  const fallback = card?.querySelector<HTMLButtonElement>('.frame-select');
  (target && !target.disabled ? target : fallback)?.focus();
}

/**
 * Emits the removal of a frame. When the focused button disappears with it, focus goes to the
 * frame that takes its place.
 * @param {number} i - Frame index to remove
 * @returns {void}
 */
function removeFrame(i: number): void {
  const hadFocus = stripRef.value?.contains(document.activeElement) ?? false;
  emit('remove', i);
  void nextTick(() => {
    if (hadFocus && !stripRef.value?.contains(document.activeElement)) {
      focusCard(Math.min(i, props.frames.length - 1), '.frame-select');
    }
  });
}

/**
 * Moves a frame one position left or right, emitting the same reorder event as a drop, and
 * keeps keyboard focus on the moved frame. Focus goes to the control of the same kind in the
 * destination card, or to its select button when that control is disabled there.
 * @param {number} i - Frame index to move
 * @param {-1 | 1} dir - Direction, -1 for left and 1 for right
 * @param {string} focusSelector - Selector of the control to focus inside the destination card
 * @returns {void}
 */
function moveFrame(i: number, dir: -1 | 1, focusSelector = '.frame-select'): void {
  const to = i + dir;
  if (props.readonly || to < 0 || to >= props.frames.length) {
    return;
  }
  emit('reorder', i, to);
  void nextTick(() => {
    focusCard(to, focusSelector);
  });
}

/**
 * Handles Alt+ArrowLeft and Alt+ArrowRight inside a card to move that frame.
 * @param {KeyboardEvent} e - Key event bubbling from a control in the card
 * @param {number} i - Frame index of the card
 * @returns {void}
 */
function onCardKeydown(e: KeyboardEvent, i: number): void {
  if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) {
    return;
  }
  e.preventDefault();
  moveFrame(i, e.key === 'ArrowLeft' ? -1 : 1);
}
</script>

<template>
  <div ref="stripRef" class="frame-strip">
    <div
      v-for="(frame, i) in frames"
      :key="i"
      class="frame-card"
      :class="{ 'frame-card--current': i === currentIndex }"
      :data-index="i"
      :draggable="!readonly"
      @click="$emit('select', i)"
      @keydown="onCardKeydown($event, i)"
      @dragstart="onDragStart($event, i)"
      @dragend="dragFrom = null"
      @dragover.prevent
      @drop.prevent="onDrop(i)"
    >
      <button
        type="button"
        class="frame-select"
        :aria-current="i === currentIndex ? 'true' : undefined"
        :aria-label="`Frame ${i + 1} of ${frames.length}`"
        :aria-keyshortcuts="readonly ? undefined : 'Alt+ArrowLeft Alt+ArrowRight'"
      >
        {{ frameLabel(i) }}
      </button>
      <LEDGrid :frame="frame" size="sm" />
      <div v-if="!readonly" class="frame-card-actions va-hit-group">
        <VAButton
          size="icon"
          class="frame-move-left"
          :disabled="i === 0"
          :aria-label="`Move frame ${i + 1} left`"
          @click.stop="moveFrame(i, -1, '.frame-move-left')"
        >
          <span aria-hidden="true">‹</span>
        </VAButton>
        <VAButton
          size="icon"
          class="frame-move-right"
          :disabled="i === frames.length - 1"
          :aria-label="`Move frame ${i + 1} right`"
          @click.stop="moveFrame(i, 1, '.frame-move-right')"
        >
          <span aria-hidden="true">›</span>
        </VAButton>
        <VAButton
          v-if="frames.length > 1"
          size="icon"
          class="frame-remove"
          :aria-label="`Remove frame ${i + 1}`"
          @click.stop="removeFrame(i)"
        >
          <span aria-hidden="true">✕</span>
        </VAButton>
      </div>
    </div>

    <template v-if="!readonly">
      <VAButton variant="dashed" class="add-btn" aria-label="Add frame" @click="$emit('add')">
        <span aria-hidden="true">+</span> Frame
      </VAButton>
      <VAButton
        variant="dashed"
        class="add-btn"
        aria-label="Duplicate frame"
        @click="$emit('duplicate')"
      >
        <span aria-hidden="true">⎘</span> Dup
      </VAButton>
    </template>
  </div>
</template>

<style scoped>
.frame-strip {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  gap: var(--va-control-gap);
  padding: var(--va-space-2) var(--va-space-3);
  border-top: var(--va-border);
  overflow-x: auto;
  flex-shrink: 0;
  background: var(--tint-surface);
}

.frame-card {
  display: flex;
  flex-direction: column;
  gap: var(--va-space-1);
  padding: var(--va-space-1);
  border: var(--va-border);
  background: var(--bg);
  cursor: pointer;
  flex-shrink: 0;
  transition: var(--va-transition-colors);
}

.frame-card--current {
  border-color: var(--accent);
  background: var(--accent-bg);
}

.frame-card:not(.frame-card--current):hover {
  border-color: var(--ink-dim);
}

.frame-card:has(.frame-select:focus-visible) {
  outline: var(--va-focus-ring);
  outline-offset: var(--va-focus-offset);
}

.frame-select {
  align-self: stretch;
  text-align: left;
  font-family: var(--font-mono);
  font-size: var(--va-label-sm-size);
  letter-spacing: var(--va-label-tight-tracking);
  text-transform: uppercase;
  color: var(--ink-dim);
  line-height: 1;
}

.frame-select:focus-visible {
  outline: none;
}

.frame-card-actions {
  display: flex;
  gap: var(--va-control-gap);
}

.frame-remove {
  margin-left: auto;
}

.add-btn {
  flex-shrink: 0;
  align-self: center;
}

@media (max-width: 767px), (max-height: 540px) {
  .frame-strip {
    padding: var(--va-space-1-5) var(--va-space-2);
  }

  .frame-select {
    font-size: var(--va-data-size);
    letter-spacing: var(--va-label-compact-tracking);
  }
}

@media (pointer: coarse) {
  .frame-select {
    min-height: var(--va-target-touch);
  }
}
</style>
