<script setup lang="ts">
import { computed, watch } from 'vue';
import { useVolumeDraft } from '@/composables/useVolumeDraft.js';

const props = defineProps<{
  /** Server-confirmed volume, 0 to 100 */
  volume: number;
  muted: boolean;
  /** Blocks input and drops local state, the display resyncs to `volume` */
  disabled?: boolean;
  /** Accessible name of the slider, defaults to "Volume" */
  label?: string;
}>();
const emit = defineEmits<{
  /** Throttled value to send to the server. */
  'update:volume': [value: number];
  /** Every change of the displayed value (gesture or resync), for mirrored UI like the fill bar. */
  preview: [value: number];
}>();

const { localVolume, isDragging, setLocal, startDrag, endDrag } = useVolumeDraft(
  () => props.volume,
  () => props.disabled,
  (value) => emit('update:volume', value),
);

let activePointerId: number | null = null;
let startY = 0;
let startVol = 0;

watch(
  localVolume,
  (v) => {
    emit('preview', v);
  },
  { immediate: true },
);

const display = computed(() => {
  if (props.muted) {
    return '—·—';
  }
  return String(Math.round(localVolume.value)).padStart(3, '0');
});

/**
 * Handles mouse wheel scroll for desktop volume adjustment.
 * Pixel mode (trackpad): divides deltaY by 25 and caps at 3 per event to tame momentum.
 * Line mode (mouse wheel): 1 unit per click.
 * @param {WheelEvent} e - Wheel event
 * @returns {void}
 */
function onWheel(e: WheelEvent): void {
  if (props.disabled) {
    return;
  }
  e.preventDefault();
  const raw = e.deltaMode === WheelEvent.DOM_DELTA_PIXEL ? -e.deltaY / 25 : -e.deltaY;
  const step = Math.max(-3, Math.min(3, Math.round(raw)));
  if (step === 0) {
    return;
  }
  setLocal(localVolume.value + step);
}

/**
 * Handles keyboard control: arrow keys step by 1, PageUp/PageDown by 10, Home/End jump to
 * 0 and 100.
 * @param {KeyboardEvent} e - Key event
 * @returns {void}
 */
function onKeydown(e: KeyboardEvent): void {
  const steps: Record<string, number> = {
    ArrowUp: 1,
    ArrowRight: 1,
    ArrowDown: -1,
    ArrowLeft: -1,
    PageUp: 10,
    PageDown: -10,
  };
  let target: number | null = null;
  const step = steps[e.key];
  if (step !== undefined) {
    target = localVolume.value + step;
  } else if (e.key === 'Home') {
    target = 0;
  } else if (e.key === 'End') {
    target = 100;
  }
  if (target === null) {
    return;
  }
  e.preventDefault();
  setLocal(target);
}

/**
 * Starts the drag-to-adjust gesture and captures the pointer so moves outside the
 * number still count.
 * @param {PointerEvent} e - Pointer down event
 * @returns {void}
 */
function onPointerDown(e: PointerEvent): void {
  if (props.disabled || isDragging.value) {
    return;
  }
  if (e.pointerType === 'mouse' && e.button !== 0) {
    return;
  }
  (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  activePointerId = e.pointerId;
  startDrag();
  startY = e.clientY;
  startVol = localVolume.value;
}

/**
 * Adjusts volume proportionally to vertical drag distance.
 * 0.5 units per px gives a 200 px travel for the full range.
 * @param {PointerEvent} e - Pointer move event
 * @returns {void}
 */
function onPointerMove(e: PointerEvent): void {
  if (!isDragging.value || e.pointerId !== activePointerId) {
    return;
  }
  e.preventDefault();
  setLocal(startVol + (startY - e.clientY) * 0.5);
}

/**
 * Finalises the drag gesture on pointerup, pointercancel or lost capture.
 * @param {PointerEvent} e - Pointer up or cancel event
 * @returns {void}
 */
function onPointerEnd(e: PointerEvent): void {
  if (e.pointerId !== activePointerId) {
    return;
  }
  endDrag();
}
</script>

<template>
  <div
    class="drag-volume"
    :class="{
      'drag-volume--muted': muted,
      'drag-volume--touching': isDragging,
      'drag-volume--disabled': disabled,
    }"
    role="slider"
    :tabindex="disabled ? -1 : 0"
    aria-valuemin="0"
    aria-valuemax="100"
    aria-orientation="vertical"
    :aria-valuenow="localVolume"
    :aria-valuetext="muted ? `${localVolume} (muted)` : undefined"
    :aria-label="label ?? 'Volume'"
    :aria-disabled="disabled || undefined"
    @wheel="onWheel"
    @keydown="onKeydown"
  >
    <span
      class="volume-number"
      @pointerdown="onPointerDown"
      @pointermove="onPointerMove"
      @pointerup="onPointerEnd"
      @pointercancel="onPointerEnd"
      @lostpointercapture="onPointerEnd"
      >{{ display }}</span
    >
    <span class="scroll-hint scroll-hint--desktop" aria-hidden="true">↕ Scroll</span>
    <span class="scroll-hint scroll-hint--mobile" aria-hidden="true">↕ Drag</span>
  </div>
</template>

<style scoped>
.drag-volume {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--va-space-1-5);
  user-select: none;
}

.volume-number {
  font-family: var(--font-mono);
  font-size: var(--va-display-xl-size);
  font-weight: var(--va-display-xl-weight);
  letter-spacing: var(--va-display-xl-tracking);
  color: var(--ink);
  line-height: 1;
  /* pointer drag adjusts volume, touch must not scroll the page */
  touch-action: none;
}

.drag-volume--muted .volume-number {
  opacity: 0.35;
}

.drag-volume--disabled {
  opacity: var(--va-opacity-disabled);
  pointer-events: none;
}

.scroll-hint {
  font-family: var(--font-mono);
  font-size: var(--va-label-sm-size);
  letter-spacing: var(--va-label-sm-tracking);
  text-transform: uppercase;
}

.scroll-hint--desktop {
  color: var(--ink-dim);
  transition: color var(--va-duration-fast) var(--va-ease);
}

.drag-volume:hover .scroll-hint--desktop {
  color: var(--accent);
}

.scroll-hint--mobile {
  display: none;
  color: var(--accent);
}

@media (max-width: 767px) {
  .drag-volume {
    touch-action: pan-y;
  }

  .volume-number {
    cursor: ns-resize;
    font-size: var(--va-display-lg-size);
  }

  .drag-volume--touching .volume-number {
    cursor: grabbing;
  }

  .scroll-hint--desktop {
    display: none;
  }

  .scroll-hint--mobile {
    display: inline;
  }
}
</style>
