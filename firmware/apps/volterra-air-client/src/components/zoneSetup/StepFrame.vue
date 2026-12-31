<script setup lang="ts">
import { onMounted, ref } from 'vue';
import VAButton from '@/components/VAButton.vue';

const {
  step,
  steps,
  busy = false,
  nextDisabled = false,
} = defineProps<{
  /** Position of the screen, counted from 1 */
  step: number;
  steps: number;
  title: string;
  /** One or two sentences below the title */
  lead: string;
  nextLabel: string;
  /** Label of the way back, no button without it */
  backLabel?: string;
  /** Problem shown above the buttons */
  error?: string | null;
  busy?: boolean;
  nextDisabled?: boolean;
}>();

defineEmits<{ back: []; next: [] }>();

const titleRef = ref<HTMLElement | null>(null);

// every screen brings its own frame, the focus follows the change
onMounted(() => {
  titleRef.value?.focus({ preventScroll: true });
});
</script>

<template>
  <div class="step-frame">
    <div class="step-body">
      <header class="step-head">
        <div class="progress" aria-hidden="true">
          <span
            v-for="i in steps"
            :key="i"
            class="progress-part"
            :class="{ 'progress-part--done': i <= step }"
          />
        </div>
        <h1 ref="titleRef" class="step-title" tabindex="-1">
          <span class="va-visually-hidden">Step {{ step }} of {{ steps }}: </span>{{ title }}
        </h1>
        <p class="step-lead">{{ lead }}</p>
      </header>
      <slot />
    </div>
    <footer class="step-foot">
      <p v-if="error" class="step-error" role="alert">{{ error }}</p>
      <div class="step-actions">
        <VAButton v-if="backLabel" class="action" @click="$emit('back')">{{ backLabel }}</VAButton>
        <VAButton
          variant="accent"
          class="action action--next"
          :disabled="busy || nextDisabled"
          @click="$emit('next')"
        >
          {{ nextLabel }}
        </VAButton>
      </div>
    </footer>
  </div>
</template>

<style scoped>
.step-frame {
  --step-width: calc(var(--va-space-unit) * 70);
  --va-page-pad-x: var(--va-space-2);
  flex: 1;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.step-body {
  flex: 1;
  min-height: 0;
  overflow-x: hidden;
  overflow-y: auto;
  padding-bottom: var(--va-space-3);
}

.step-body > * {
  width: 100%;
  max-width: var(--step-width);
  margin-inline: auto;
}

.step-head {
  display: flex;
  flex-direction: column;
  gap: var(--va-space-1-5);
  padding: var(--va-space-3) var(--va-space-2);
}

.progress {
  display: flex;
  gap: var(--va-space-half);
  margin-bottom: var(--va-space-1);
}

.progress-part {
  flex: 1;
  height: var(--va-stroke-thick);
  background: var(--rule);
}

.progress-part--done {
  background: var(--accent);
}

.step-title {
  font-size: var(--va-heading-size);
  font-weight: var(--va-heading-weight);
  letter-spacing: var(--va-heading-tracking);
  line-height: 1.1;
}

/* focus target for the change between the screens, not an operable element */
.step-title:focus {
  outline: none;
}

.step-lead {
  font-size: var(--va-title-size);
  color: var(--ink-mid);
}

.step-foot {
  flex-shrink: 0;
  padding: var(--va-space-1-5) var(--va-space-2);
  border-top: var(--va-border);
}

.step-foot > * {
  max-width: var(--step-width);
  margin-inline: auto;
}

.step-error {
  margin-bottom: var(--va-space-1-5);
  color: var(--accent);
}

.step-actions {
  display: flex;
  gap: var(--va-space-1);
}

.action {
  height: var(--va-target-touch);
  font-size: var(--va-data-size);
}

.action--next {
  flex: 1;
}
</style>
