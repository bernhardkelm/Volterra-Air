<script setup lang="ts">
import { computed, ref, useId } from 'vue';
import VAButton from '@/components/VAButton.vue';

const { secret = false } = defineProps<{
  label: string;
  /** Hides the input and adds a button that shows it */
  secret?: boolean;
  /** Short help below the input */
  hint?: string;
  autocomplete?: string;
  /** Field name, password managers use it to recognise the field */
  name?: string;
  /** Most characters that can be typed */
  maxlength?: number;
  /** Upper case while typing, off by default for names and codes that are case-sensitive */
  autocapitalize?: 'none' | 'words';
}>();

const model = defineModel<string>({ required: true });
const visible = ref(false);
const inputId = useId();
const hintId = `${inputId}-hint`;
const type = computed(() => (secret && !visible.value ? 'password' : 'text'));
</script>

<template>
  <div class="text-field">
    <label :for="inputId" class="field-label">{{ label }}</label>
    <div class="field-row">
      <input
        :id="inputId"
        v-model="model"
        class="field-input"
        :type="type"
        :name="name"
        :autocomplete="autocomplete ?? 'off'"
        :maxlength="maxlength"
        :autocapitalize="autocapitalize ?? 'none'"
        autocorrect="off"
        spellcheck="false"
        :aria-describedby="hint ? hintId : undefined"
      />
      <VAButton
        v-if="secret"
        :aria-label="`Show ${label}`"
        :aria-pressed="visible"
        @click="visible = !visible"
      >
        {{ visible ? 'Hide' : 'Show' }}
      </VAButton>
    </div>
    <p v-if="hint" :id="hintId" class="field-hint">{{ hint }}</p>
  </div>
</template>

<style scoped>
.text-field {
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

.field-row {
  display: flex;
  align-items: center;
  gap: var(--va-space-1);
}

/* 16px input text keeps iOS from zooming on focus */
.field-input {
  flex: 1;
  min-width: 0;
  height: var(--va-target-touch);
  padding: 0 var(--va-control-pad-x);
  border: var(--va-border-dim);
  font-family: var(--font-mono);
  font-size: var(--va-font-base);
}

.field-input:focus {
  border-color: var(--ink);
}

.field-hint {
  font-size: var(--va-data-size);
  color: var(--ink-mid);
}
</style>
