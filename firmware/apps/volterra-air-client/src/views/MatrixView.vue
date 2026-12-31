<script setup lang="ts">
import { useAnimationActions } from '@/composables/useAnimationActions.js';
import { useAnimationsStore } from '@/stores/animations.js';
import AnimLibrary from '@/components/matrix/AnimLibrary.vue';
import MatrixEditor from '@/components/matrix/MatrixEditor.vue';

const animationsStore = useAnimationsStore();
const actions = useAnimationActions();
</script>

<template>
  <div class="matrix-view">
    <AnimLibrary
      :animations="animationsStore.animations"
      :selected-id="animationsStore.selectedId"
      @select="animationsStore.selectAnimation"
      @new="actions.create"
      @duplicate="actions.duplicate"
      @delete="actions.remove"
    />

    <MatrixEditor
      :animation="animationsStore.selectedAnimation"
      @update:name="actions.rename"
      @update:fps="actions.setFps"
      @update:frames="actions.setFrames"
      @duplicate="actions.duplicateSelected"
      @test="actions.testSelected"
    />
  </div>
</template>

<style scoped>
.matrix-view {
  flex: 1;
  display: flex;
  flex-direction: row;
  overflow: hidden;
  position: relative;
}

@media (max-width: 767px), (max-height: 540px) {
  .matrix-view {
    flex-direction: column;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
  }
}
</style>
