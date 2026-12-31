<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import { findCountries } from '@/lib/countries.js';
import type { CountryOption } from '@/lib/countries.js';

const MAX_RESULTS = 5;

const props = defineProps<{ options: readonly CountryOption[] }>();

/** Two-letter code, empty while nothing is chosen */
const model = defineModel<string>({ required: true });

const inputId = useId();
const listId = `${inputId}-list`;
/** Typed text, null while the field shows the chosen country */
const query = ref<string | null>(null);
const activeIndex = ref(0);

const chosen = computed(
  () => props.options.find(({ value }) => value === model.value)?.label ?? '',
);
const results = computed(() => findCountries(props.options, query.value ?? '', MAX_RESULTS));
const isOpen = computed(() => (query.value ?? '').trim() !== '');

/**
 * Selects the shown name, so typing replaces it.
 *
 * @param {FocusEvent} event - Focus of the input
 * @returns {void}
 */
function selectText(event: FocusEvent): void {
  (event.target as HTMLInputElement).select();
}

/**
 * Takes over typed text.
 *
 * @param {Event} event - Input event
 * @returns {void}
 */
function type(event: Event): void {
  query.value = (event.target as HTMLInputElement).value;
  activeIndex.value = 0;
}

/**
 * Chooses a country and closes the list.
 *
 * @param {CountryOption | undefined} option - Country, undefined keeps the one before
 * @returns {void}
 */
function choose(option: CountryOption | undefined): void {
  if (option !== undefined) {
    model.value = option.value;
  }
  query.value = null;
}

/**
 * Moves through the results, wrapping at both ends.
 *
 * @param {1 | -1} delta - Direction
 * @returns {void}
 */
function move(delta: 1 | -1): void {
  const count = results.value.length;
  if (count > 0) {
    activeIndex.value = (activeIndex.value + delta + count) % count;
  }
}

/**
 * Chooses the marked country instead of sending the form while the list is open.
 *
 * @param {KeyboardEvent} event - Enter key
 * @returns {void}
 */
function confirm(event: KeyboardEvent): void {
  if (isOpen.value) {
    event.preventDefault();
    choose(results.value[activeIndex.value]);
  }
}

/**
 * Closes the list. A text that leaves only one country chooses it, any other is dropped.
 *
 * @returns {void}
 */
function leave(): void {
  choose(results.value.length === 1 ? results.value[0] : undefined);
}
</script>

<template>
  <div class="country-field">
    <label :for="inputId" class="field-label">Country</label>
    <div class="field-box">
      <input
        :id="inputId"
        class="field-input"
        type="text"
        role="combobox"
        aria-autocomplete="list"
        :aria-expanded="isOpen"
        :aria-controls="listId"
        :aria-activedescendant="isOpen ? `${listId}-${activeIndex}` : undefined"
        autocomplete="off"
        autocorrect="off"
        spellcheck="false"
        placeholder="Type to search"
        :value="query ?? chosen"
        @focus="selectText"
        @input="type"
        @blur="leave"
        @keydown.down.prevent="move(1)"
        @keydown.up.prevent="move(-1)"
        @keydown.enter="confirm"
        @keydown.esc="choose(undefined)"
      />
      <ul v-show="isOpen" :id="listId" class="results" role="listbox" aria-label="Countries">
        <!-- the default of mousedown would blur the input and close the list before the click -->
        <li
          v-for="(option, i) in results"
          :id="`${listId}-${i}`"
          :key="option.value"
          class="result"
          :class="{ 'result--active': i === activeIndex }"
          role="option"
          :aria-selected="i === activeIndex"
          @mousedown.prevent
          @click="choose(option)"
        >
          {{ option.label }}
        </li>
        <li v-if="results.length === 0" class="result result--none">No country found</li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.country-field {
  display: flex;
  flex-direction: column;
  gap: var(--va-space-half);
}

.field-label {
  font-family: var(--font-mono);
  font-size: var(--va-data-size);
  letter-spacing: var(--va-label-compact-tracking);
  text-transform: uppercase;
  color: var(--ink-mid);
}

.field-box {
  position: relative;
}

/* 16px text keeps iOS from zooming on focus */
.field-input {
  width: 100%;
  height: var(--va-target-touch);
  padding: 0 var(--va-control-pad-x);
  border: var(--va-border-dim);
  font-family: var(--font-mono);
  font-size: var(--va-font-base);
}

.field-input:focus {
  border-color: var(--ink);
}

/* above the fields below, their place must not move while somebody taps */
.results {
  position: absolute;
  top: 100%;
  left: 0;
  right: 0;
  z-index: var(--va-z-dropdown);
  border: var(--va-border-ink);
  border-top: none;
  background: var(--bg);
  list-style: none;
}

.result {
  display: flex;
  align-items: center;
  min-height: var(--va-target-touch);
  padding: 0 var(--va-control-pad-x);
  cursor: pointer;
}

.result--active {
  background: var(--accent-bg);
  color: var(--accent);
}

.result--none {
  color: var(--ink-mid);
  cursor: default;
}
</style>
