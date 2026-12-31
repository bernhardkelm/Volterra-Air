<script setup lang="ts">
import type { LedFrame } from '@volterra/types';
import { ref } from 'vue';
import { MATRIX_SIZE } from '@/lib/matrixFrame.js';

const props = defineProps<{
  frame: LedFrame;
  size: 'xs' | 'sm' | 'md' | 'lg';
  /** Enables pointer painting and keyboard editing, each changed cell emits `toggle` */
  editable?: boolean;
}>();

const emit = defineEmits<{ toggle: [row: number, col: number] }>();

const gridRef = ref<HTMLElement | null>(null);
let paintMode: boolean | null = null;
let activePointerId: number | null = null;
let lastCell = -1;

// roving tabindex position, the only cell reachable with Tab
const focusRow = ref(0);
const focusCol = ref(0);

/**
 * Returns whether the cell at a position is lit.
 * @param {number} r - Row index
 * @param {number} c - Column index
 * @returns {boolean} - True when the LED is on
 */
function isOn(r: number, c: number): boolean {
  return props.frame[r]?.[c] === 'O';
}

/**
 * Builds the accessible name of a cell from its position and state.
 * @param {number} r - Row index
 * @param {number} c - Column index
 * @returns {string} - Label such as "Row 1, column 3, on"
 */
function cellLabel(r: number, c: number): string {
  return `Row ${r + 1}, column ${c + 1}, ${isOn(r, c) ? 'on' : 'off'}`;
}

/**
 * Finds the grid cell under a viewport point. Uses elementFromPoint because with pointer
 * capture (and on touch) events keep targeting the element where the stroke started.
 * @param {number} x - Client X
 * @param {number} y - Client Y
 * @returns {[number, number] | null} - [row, col] of the cell, or null when outside the grid
 */
function cellAt(x: number, y: number): [number, number] | null {
  const el = document.elementFromPoint(x, y);
  const cell = el instanceof HTMLElement ? el.closest<HTMLElement>('.led-cell') : null;
  if (!cell || !gridRef.value?.contains(cell)) {
    return null;
  }
  const r = Number(cell.dataset.r);
  const c = Number(cell.dataset.c);
  return Number.isInteger(r) && Number.isInteger(c) ? [r, c] : null;
}

/**
 * Starts a paint stroke. Sets the paint mode to the opposite of the touched cell
 * so the entire drag either turns cells on or off, never mixing.
 * @param {PointerEvent} e - Pointer down event
 * @returns {void}
 */
function onPointerDown(e: PointerEvent): void {
  if (!props.editable || activePointerId !== null) {
    return;
  }
  if (e.pointerType === 'mouse' && e.button !== 0) {
    return;
  }
  const hit = cellAt(e.clientX, e.clientY);
  if (!hit) {
    return;
  }
  e.preventDefault();
  gridRef.value?.setPointerCapture(e.pointerId);
  activePointerId = e.pointerId;
  const [r, c] = hit;
  paintMode = !isOn(r, c);
  lastCell = r * MATRIX_SIZE + c;
  focusRow.value = r;
  focusCol.value = c;
  emit('toggle', r, c);
}

/**
 * Continues a paint stroke as the pointer moves over cells.
 * Only toggles cells that differ from the current paint mode to avoid flicker.
 * @param {PointerEvent} e - Pointer move event
 * @returns {void}
 */
function onPointerMove(e: PointerEvent): void {
  if (e.pointerId !== activePointerId || paintMode === null) {
    return;
  }
  if (!props.editable) {
    endStroke();
    return;
  }
  const hit = cellAt(e.clientX, e.clientY);
  if (!hit) {
    return;
  }
  const [r, c] = hit;
  if (r * MATRIX_SIZE + c === lastCell) {
    return;
  }
  lastCell = r * MATRIX_SIZE + c;
  if (isOn(r, c) !== paintMode) {
    emit('toggle', r, c);
  }
}

/**
 * Ends the paint stroke on pointerup, pointercancel or lost capture.
 * @param {PointerEvent} e - Pointer event
 * @returns {void}
 */
function onPointerEnd(e: PointerEvent): void {
  if (e.pointerId !== activePointerId) {
    return;
  }
  endStroke();
}

/**
 * Resets stroke state.
 * @returns {void}
 */
function endStroke(): void {
  paintMode = null;
  activePointerId = null;
  lastCell = -1;
}

/**
 * Moves the roving focus to a cell, clamped to the grid, and focuses its element.
 * @param {number} r - Target row index
 * @param {number} c - Target column index
 * @returns {void}
 */
function focusCell(r: number, c: number): void {
  const last = MATRIX_SIZE - 1;
  focusRow.value = Math.max(0, Math.min(last, r));
  focusCol.value = Math.max(0, Math.min(last, c));
  const selector = `.led-cell[data-r="${focusRow.value}"][data-c="${focusCol.value}"]`;
  gridRef.value?.querySelector<HTMLElement>(selector)?.focus();
}

/**
 * Handles grid keyboard navigation on a cell: arrows move, Home/End jump to the row edges
 * (with Ctrl to the grid corners), Space and Enter toggle the cell.
 * @param {KeyboardEvent} e - Key event from a cell
 * @param {number} r - Row index of the cell
 * @param {number} c - Column index of the cell
 * @returns {void}
 */
function onCellKeydown(e: KeyboardEvent, r: number, c: number): void {
  if (!props.editable) {
    return;
  }
  const last = MATRIX_SIZE - 1;
  const moves: Record<string, [number, number]> = {
    ArrowUp: [r - 1, c],
    ArrowDown: [r + 1, c],
    ArrowLeft: [r, c - 1],
    ArrowRight: [r, c + 1],
    Home: e.ctrlKey ? [0, 0] : [r, 0],
    End: e.ctrlKey ? [last, last] : [r, last],
  };
  const target = moves[e.key];
  if (target) {
    e.preventDefault();
    focusCell(target[0], target[1]);
    return;
  }
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    emit('toggle', r, c);
  }
}

/**
 * Syncs the roving position when a cell gains focus by pointer or programmatically.
 * @param {number} r - Row index
 * @param {number} c - Column index
 * @returns {void}
 */
function onCellFocus(r: number, c: number): void {
  focusRow.value = r;
  focusCol.value = c;
}
</script>

<template>
  <div
    ref="gridRef"
    class="led-grid"
    :class="[`led-grid--${size}`, { 'led-grid--editable': editable }]"
    :role="editable ? 'grid' : size === 'lg' ? 'img' : undefined"
    :aria-label="editable ? 'LED frame editor' : size === 'lg' ? 'LED frame' : undefined"
    :aria-hidden="!editable && size !== 'lg' ? 'true' : undefined"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerEnd"
    @pointercancel="onPointerEnd"
    @lostpointercapture="onPointerEnd"
  >
    <div v-for="(row, r) in frame" :key="r" class="led-row" :role="editable ? 'row' : undefined">
      <div
        v-for="(cell, c) in row"
        :key="c"
        class="led-cell"
        :class="{ 'led-cell--on': cell === 'O' }"
        :data-r="r"
        :data-c="c"
        :role="editable ? 'gridcell' : undefined"
        :tabindex="editable ? (r === focusRow && c === focusCol ? 0 : -1) : undefined"
        :aria-label="editable ? cellLabel(r, c) : undefined"
        @keydown="onCellKeydown($event, r, c)"
        @focus="onCellFocus(r, c)"
      />
    </div>
  </div>
</template>

<style scoped>
.led-grid {
  display: grid;
  grid-template-columns: repeat(v-bind(MATRIX_SIZE), var(--cell));
  grid-template-rows: repeat(v-bind(MATRIX_SIZE), var(--cell));
  gap: var(--gap);
  padding: var(--pad);
  background: var(--led-panel);
  border: var(--va-border);
  user-select: none;
}

/* rows only carry grid semantics, cells stay direct grid items */
.led-row {
  display: contents;
}

/* panel geometry per size, fixed pixel pitch outside the spacing scale */
.led-grid--xs {
  --cell: 6px;
  --dot: 4px;
  --gap: 1px;
  --pad: 4px;
}

.led-grid--sm {
  --cell: 10px;
  --dot: 6px;
  --gap: 1px;
  --pad: 6px;
}

.led-grid--md {
  --cell: 12px;
  --dot: 8px;
  --gap: 1px;
  --pad: 6px;
}

.led-grid--lg {
  --cell: 44px;
  --dot: 30px;
  --gap: 6px;
  --pad: 14px;
}

.led-grid--md,
.led-grid--sm,
.led-grid--xs {
  background: var(--led-panel-thumb);
}

.led-grid--editable {
  cursor: crosshair;
  /* touch drags paint instead of scrolling the page */
  touch-action: none;
}

.led-cell {
  width: var(--cell);
  height: var(--cell);
  display: flex;
  align-items: center;
  justify-content: center;
}

.led-cell:focus-visible {
  outline: var(--va-stroke-thick) solid var(--led-focus);
  outline-offset: 0;
}

.led-cell::after {
  content: '';
  width: var(--dot);
  height: var(--dot);
  border-radius: 50%;
  background: var(--led-off);
  box-shadow: var(--va-shadow-led-off);
  transition:
    background-color var(--va-duration-instant) var(--va-ease),
    box-shadow var(--va-duration-instant) var(--va-ease);
}

.led-cell--on::after {
  background: var(--led-on);
  box-shadow: var(--va-shadow-led-glow);
}

.led-grid--xs .led-cell--on::after,
.led-grid--sm .led-cell--on::after,
.led-grid--md .led-cell--on::after {
  box-shadow: var(--va-shadow-led-glow-sm);
}

/* editor grid as a fluid square, capped at its desktop size and the viewport height */
@media (max-width: 767px), (max-height: 540px) {
  .led-grid--lg {
    --dot: 68%;
    width: min(
      100%,
      calc((var(--cell) + var(--gap)) * v-bind(MATRIX_SIZE) - var(--gap) + var(--pad) * 2 + 2px),
      calc(100dvh - var(--va-header-h) - var(--va-nav-h) - var(--va-footer-h) - var(--va-space-2))
    );
    aspect-ratio: 1;
    grid-template-columns: repeat(v-bind(MATRIX_SIZE), 1fr);
    grid-template-rows: repeat(v-bind(MATRIX_SIZE), 1fr);
  }

  .led-grid--lg .led-cell {
    width: auto;
    height: auto;
    min-width: 0;
  }

  .led-grid--lg .led-cell::after {
    height: auto;
    aspect-ratio: 1;
  }
}
</style>
