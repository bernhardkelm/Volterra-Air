<script setup lang="ts">
import { useId } from 'vue';
import VAButton from '@/components/VAButton.vue';

defineEmits<{
  clear: [];
  fill: [];
  invert: [];
  duplicate: [];
  add: [];
}>();

const labelId = useId();
</script>

<template>
  <div class="frame-tools">
    <div class="tools-group" role="group" :aria-labelledby="`${labelId}-cells`">
      <div :id="`${labelId}-cells`" class="va-caption tools-label">Frame Tools</div>
      <VAButton class="tool-btn" @click="$emit('clear')">Clear</VAButton>
      <VAButton class="tool-btn" @click="$emit('fill')">Fill all</VAButton>
      <VAButton class="tool-btn" @click="$emit('invert')">Invert</VAButton>
    </div>
    <div class="tools-group" role="group" :aria-labelledby="`${labelId}-frames`">
      <div :id="`${labelId}-frames`" class="va-caption tools-label">Frame</div>
      <VAButton class="tool-btn" @click="$emit('duplicate')">
        <span aria-hidden="true">⎘</span> Duplicate
      </VAButton>
      <VAButton class="tool-btn" @click="$emit('add')">
        <span aria-hidden="true">+</span> Add blank
      </VAButton>
    </div>
  </div>
</template>

<style scoped>
.frame-tools {
  width: 160px;
  min-width: 160px;
  padding: var(--va-space-3) var(--va-space-2);
  display: flex;
  flex-direction: column;
  gap: var(--va-space-3);
  border-left: var(--va-border);
  overflow-y: auto;
}

.tools-group {
  display: flex;
  flex-direction: column;
  gap: var(--va-control-gap);
}

.tools-label {
  margin-bottom: var(--va-space-half);
}

.tool-btn {
  width: 100%;
  justify-content: flex-start;
}

@media (max-width: 767px), (max-height: 540px) {
  .frame-tools {
    width: auto;
    min-width: 0;
    flex-direction: row;
    flex-wrap: wrap;
    border-left: none;
    border-top: var(--va-border);
    padding: var(--va-space-1-5) var(--va-space-2);
    gap: var(--va-control-gap);
    overflow: visible;
  }

  .tools-group {
    position: relative;
    flex: 1 1 auto;
    flex-direction: row;
    flex-wrap: wrap;
  }

  /* group names stay readable by assistive technology, the row itself shows no captions */
  .tools-label {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
    white-space: nowrap;
  }

  .tool-btn {
    flex: 1 1 auto;
    width: auto;
    justify-content: center;
  }
}
</style>
