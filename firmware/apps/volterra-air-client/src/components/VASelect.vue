<script setup lang="ts" generic="T extends string | number">
import { ref, computed, watch, nextTick, onMounted, onBeforeUnmount, useId } from 'vue';

const props = defineProps<{
  modelValue: T;
  options: Array<{ value: T; label: string }>;
  /** Accessible name of the control, read together with the selected value */
  label: string;
}>();

const emit = defineEmits<{ 'update:modelValue': [value: T] }>();

const open = ref(false);
const rootRef = ref<HTMLElement | null>(null);
const listRef = ref<HTMLElement | null>(null);
const focusedIndex = ref(-1);
const listId = useId();
const labelId = `${listId}-label`;
const valueId = `${listId}-value`;

const selectedLabel = computed(
  () => props.options.find((o) => o.value === props.modelValue)?.label ?? '—',
);

const activeDescendant = computed(() =>
  open.value && focusedIndex.value >= 0 ? `${listId}-${focusedIndex.value}` : undefined,
);

watch(focusedIndex, (i) => {
  if (i < 0) {
    return;
  }
  void nextTick(() => {
    listRef.value?.children[i]?.scrollIntoView({ block: 'nearest' });
  });
});

/**
 * Opens the dropdown with keyboard focus on the current selection.
 * @returns {void}
 */
function openList(): void {
  open.value = true;
  focusedIndex.value = props.options.findIndex((o) => o.value === props.modelValue);
}

/**
 * Closes the dropdown and clears the keyboard focus.
 * @returns {void}
 */
function closeList(): void {
  open.value = false;
  focusedIndex.value = -1;
}

/**
 * Selects an option, emits the new value, and closes the dropdown.
 * @param {T} value - The selected option value
 * @returns {void}
 */
function select(value: T): void {
  emit('update:modelValue', value);
  closeList();
}

/**
 * Toggles the dropdown open or closed.
 * @returns {void}
 */
function toggle(): void {
  if (open.value) {
    closeList();
  } else {
    openList();
  }
}

/**
 * Handles keyboard navigation: Escape and Tab close, ArrowDown/Up move focus,
 * Enter or Space select the focused option.
 * @param {KeyboardEvent} e - Keyboard event from the trigger button
 * @returns {void}
 */
function onKeydown(e: KeyboardEvent): void {
  if (e.key === 'Escape' || e.key === 'Tab') {
    closeList();
    return;
  }
  if (!open.value) {
    if (e.key === 'Enter' || e.key === ' ' || e.key === 'ArrowDown') {
      e.preventDefault();
      openList();
    }
    return;
  }
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    focusedIndex.value = Math.min(focusedIndex.value + 1, props.options.length - 1);
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    focusedIndex.value = Math.max(focusedIndex.value - 1, 0);
  } else if ((e.key === 'Enter' || e.key === ' ') && focusedIndex.value >= 0) {
    e.preventDefault();
    const opt = props.options[focusedIndex.value];
    if (opt) {
      select(opt.value);
    }
  }
}

/**
 * Closes the dropdown when a click occurs outside the component.
 * @param {MouseEvent} e - Document mousedown event
 * @returns {void}
 */
function onDocMousedown(e: MouseEvent): void {
  if (rootRef.value && !rootRef.value.contains(e.target as Node)) {
    closeList();
  }
}

onMounted(() => document.addEventListener('mousedown', onDocMousedown));
onBeforeUnmount(() => document.removeEventListener('mousedown', onDocMousedown));
</script>

<template>
  <div ref="rootRef" class="va-select" :class="{ 'va-select--open': open }">
    <button
      type="button"
      class="va-select-trigger va-hit-area"
      role="combobox"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-controls="open ? listId : undefined"
      :aria-activedescendant="activeDescendant"
      :aria-labelledby="`${labelId} ${valueId}`"
      @click="toggle"
      @keydown="onKeydown"
    >
      <span :id="labelId" class="va-visually-hidden">{{ label }}</span>
      <span :id="valueId" class="va-select-value">{{ selectedLabel }}</span>
      <span class="va-select-arrow" aria-hidden="true">▾</span>
    </button>
    <ul
      v-if="open"
      :id="listId"
      ref="listRef"
      class="va-select-dropdown"
      role="listbox"
      :aria-labelledby="labelId"
    >
      <li
        v-for="(opt, i) in options"
        :id="`${listId}-${i}`"
        :key="String(opt.value)"
        class="va-select-option"
        :class="{
          'va-select-option--selected': opt.value === modelValue,
          'va-select-option--focused': i === focusedIndex,
        }"
        role="option"
        :aria-selected="opt.value === modelValue"
        @mousedown.prevent
        @click="select(opt.value)"
      >
        {{ opt.label }}
      </li>
    </ul>
  </div>
</template>

<style scoped>
.va-select {
  position: relative;
  display: inline-flex;
}

.va-select-trigger {
  display: inline-flex;
  align-items: center;
  gap: 0;
  height: var(--va-control-h);
  border: var(--va-border-dim);
  padding: 0 var(--va-space-4) 0 var(--va-control-pad-x);
  font-family: var(--font-mono);
  font-size: var(--va-control-font-size);
  letter-spacing: var(--va-control-tracking);
  line-height: 1;
  text-transform: uppercase;
  color: var(--ink);
  background: transparent;
  cursor: pointer;
  min-width: 180px;
  position: relative;
  text-align: left;
  transition: border-color var(--va-duration-fast) var(--va-ease);
}

.va-select-trigger:focus {
  border-color: var(--ink);
}

.va-select--open .va-select-trigger {
  border-color: var(--ink);
}

.va-select-value {
  flex: 1;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.va-select-arrow {
  position: absolute;
  right: var(--va-control-pad-x);
  top: 50%;
  transform: translateY(-50%);
  font-size: var(--va-label-sm-size);
  color: var(--ink-dim);
  pointer-events: none;
  transition: transform var(--va-duration-fast) var(--va-ease);
}

.va-select--open .va-select-arrow {
  transform: translateY(-50%) rotate(180deg);
}

.va-select-dropdown {
  position: absolute;
  top: calc(100% + var(--va-space-quarter));
  left: 0;
  min-width: 100%;
  background: var(--bg);
  border: var(--va-border);
  z-index: var(--va-z-dropdown);
  list-style: none;
  margin: 0;
  padding: var(--va-space-half) 0;
  max-height: 240px;
  overflow-y: auto;
}

.va-select-option {
  display: flex;
  align-items: center;
  min-height: var(--va-control-h);
  padding: 0 var(--va-control-pad-x);
  font-family: var(--font-mono);
  font-size: var(--va-control-font-size);
  letter-spacing: var(--va-control-tracking);
  text-transform: uppercase;
  color: var(--ink-mid);
  cursor: pointer;
  white-space: nowrap;
}

.va-select-option:hover,
.va-select-option--focused {
  background: var(--accent-bg);
  color: var(--ink);
}

.va-select-option--selected {
  color: var(--accent);
}

.va-select-option--selected.va-select-option--focused,
.va-select-option--selected:hover {
  background: var(--accent-bg);
  color: var(--accent);
}

@media (max-width: 767px) {
  .va-select-trigger {
    min-width: 0;
    width: 100%;
  }
  .va-select-dropdown {
    min-width: 0;
    width: max-content;
    max-width: calc(100vw - 2 * var(--va-space-2));
  }
}

/* options form a list, rows keep a full touch target height */
@media (pointer: coarse) {
  .va-select-option {
    min-height: var(--va-target-touch);
  }
}
</style>
