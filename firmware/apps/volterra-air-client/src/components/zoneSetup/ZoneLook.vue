<script setup lang="ts">
import { useId } from 'vue';
import { MAX_ZONE_NAME_LENGTH } from '@/lib/limits.js';
import VAButton from '@/components/VAButton.vue';
import IconPicker from '@/components/zoneSetup/IconPicker.vue';
import ZoneIcon from '@/components/zoneSetup/ZoneIcon.vue';
import TextField from '@/components/TextField.vue';

defineProps<{
  /** Number of the knob that belongs to the zone */
  knob: number;
  /** Shows the icons to choose from */
  open: boolean;
}>();

defineEmits<{ toggle: [] }>();

const name = defineModel<string>('name', { required: true });
const iconId = defineModel<string>('iconId', { required: true });
const pickerId = useId();
</script>

<template>
  <div class="zone-look">
    <div class="look-row">
      <ZoneIcon :icon-id="iconId" />
      <div class="look-fields">
        <TextField
          v-model="name"
          :label="`Knob ${knob}`"
          :maxlength="MAX_ZONE_NAME_LENGTH"
          autocapitalize="words"
        />
        <VAButton :aria-expanded="open" :aria-controls="pickerId" @click="$emit('toggle')">
          {{ open ? 'Close icons' : 'Change icon' }}
        </VAButton>
      </div>
    </div>
    <div :id="pickerId">
      <IconPicker v-if="open" v-model="iconId" :label="`Icon for ${name}`" />
    </div>
  </div>
</template>

<style scoped>
.zone-look {
  padding: var(--va-space-2);
  border-bottom: var(--va-border);
}

.look-row {
  display: flex;
  align-items: center;
  gap: var(--va-space-2);
}

.look-fields {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--va-space-1);
}

.look-fields > :first-child {
  width: 100%;
}
</style>
