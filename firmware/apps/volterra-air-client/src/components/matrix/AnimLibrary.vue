<script setup lang="ts">
import type { AnimationEntry } from '@volterra/types';
import { computed, nextTick, ref, useId, watch } from 'vue';
import VAButton from '@/components/VAButton.vue';
import AnimListItem from './AnimListItem.vue';

const props = defineProps<{
  animations: AnimationEntry[];
  selectedId: string | null;
}>();

defineEmits<{
  select: [id: string];
  new: [];
  duplicate: [id: string];
  delete: [id: string];
}>();

const listId = useId();
const listRef = ref<HTMLElement | null>(null);
const toggleRef = ref<HTMLButtonElement | null>(null);

// only the compact layout collapses the list, the desktop sidebar always shows it
const expanded = ref(props.selectedId === null);

const groups = computed(() => [
  {
    label: 'Custom',
    items: props.animations.filter((a) => a.kind === 'custom'),
    deletable: true,
  },
  {
    label: 'Built-in',
    items: props.animations.filter((a) => a.kind === 'predefined'),
    deletable: false,
  },
]);

const selectedName = computed(
  () => props.animations.find((a) => a.id === props.selectedId)?.name ?? null,
);

watch(
  () => props.selectedId,
  (id) => {
    if (id === null) {
      expanded.value = true;
      return;
    }
    const hadFocus = listRef.value?.contains(document.activeElement) ?? false;
    expanded.value = false;
    if (hadFocus) {
      void nextTick(() => toggleRef.value?.focus());
    }
  },
);
</script>

<template>
  <div class="library" :class="{ 'library--collapsed': !expanded }">
    <div class="library-header">
      <div class="library-title-block">
        <span class="va-caption library-caption">Library</span>
        <span class="library-title">Animations</span>
      </div>
      <button
        ref="toggleRef"
        type="button"
        class="library-toggle"
        :aria-expanded="expanded"
        :aria-controls="listId"
        @click="expanded = !expanded"
      >
        <span class="library-caption">Library</span>
        <span class="library-toggle-name">{{ selectedName ?? 'Choose an animation' }}</span>
        <span class="library-toggle-arrow" aria-hidden="true">▾</span>
      </button>
      <VAButton variant="accent" aria-label="New animation" @click="$emit('new')">
        <span aria-hidden="true">+</span> New
      </VAButton>
    </div>

    <div :id="listId" ref="listRef" class="library-list">
      <template v-for="group in groups" :key="group.label">
        <div v-if="group.items.length > 0">
          <div class="va-caption group-header">{{ group.label }} · {{ group.items.length }}</div>
          <AnimListItem
            v-for="anim in group.items"
            :key="anim.id"
            :animation="anim"
            :selected="anim.id === selectedId"
            :show-delete="group.deletable"
            @select="$emit('select', anim.id)"
            @duplicate="$emit('duplicate', anim.id)"
            @delete="$emit('delete', anim.id)"
          />
        </div>
      </template>

      <div v-if="animations.length === 0" class="library-empty">No animations</div>
    </div>
  </div>
</template>

<style scoped>
.library {
  width: 320px;
  min-width: 320px;
  border-right: var(--va-border);
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.library-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: var(--va-space-3) var(--va-space-3) var(--va-space-2);
  border-bottom: var(--va-border);
  flex-shrink: 0;
}

.library-title-block {
  display: flex;
  flex-direction: column;
  gap: var(--va-space-half);
}

.library-caption {
  line-height: 1;
}

.library-title {
  font-family: var(--font-main);
  font-size: var(--va-title-size);
  font-weight: var(--va-weight-bold);
  letter-spacing: var(--va-title-tracking);
  color: var(--ink);
  line-height: 1;
}

.library-list {
  flex: 1;
  overflow-y: auto;
}

.group-header {
  padding: var(--va-space-2) var(--va-space-3) var(--va-space-1);
}

.library-empty {
  padding: var(--va-space-5);
  font-family: var(--font-mono);
  font-size: var(--va-label-size);
  letter-spacing: var(--va-label-tracking);
  text-transform: uppercase;
  color: var(--ink-dim);
  text-align: center;
}

/* disclosure only exists in the compact layout */
.library-toggle {
  display: none;
}

@media (max-width: 767px), (max-height: 540px) {
  .library {
    width: 100%;
    min-width: 0;
    flex-shrink: 0;
    border-right: none;
    border-bottom: var(--va-border);
    overflow: visible;
  }

  .library-header {
    gap: var(--va-space-2);
    padding: var(--va-space-1-5) var(--va-space-2);
  }

  .library-title-block {
    display: none;
  }

  .library-toggle {
    flex: 1;
    min-width: 0;
    min-height: var(--va-target-touch);
    display: flex;
    align-items: center;
    gap: var(--va-space-1);
    text-align: left;
  }

  .library-caption,
  .group-header {
    font-size: var(--va-data-size);
  }

  .library-caption {
    font-family: var(--font-mono);
    letter-spacing: var(--va-label-compact-tracking);
    text-transform: uppercase;
    color: var(--ink-dim);
  }

  .library-toggle-name {
    flex: 1;
    min-width: 0;
    font-family: var(--font-main);
    font-size: var(--va-title-size);
    font-weight: var(--va-weight-bold);
    letter-spacing: var(--va-title-tracking);
    color: var(--ink);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .library-toggle-arrow {
    color: var(--ink-dim);
    transition: transform var(--va-duration-fast) var(--va-ease);
  }

  .library-toggle[aria-expanded='true'] .library-toggle-arrow {
    transform: rotate(180deg);
  }

  .library-list {
    flex: none;
    overflow: visible;
  }

  .library--collapsed .library-header {
    border-bottom: none;
  }

  .library--collapsed .library-list {
    display: none;
  }

  .group-header {
    padding: var(--va-space-1) var(--va-space-2) var(--va-space-half);
  }
}
</style>
