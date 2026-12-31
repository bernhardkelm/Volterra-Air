<script setup lang="ts">
import { ref } from 'vue';
import type { AccessRequest } from '@volterra/types';
import { accessProblem } from '@/lib/setupForm.js';
import VAButton from '@/components/VAButton.vue';
import StepHeader from '@/components/setup/StepHeader.vue';
import TextField from '@/components/TextField.vue';

const props = defineProps<{
  /** Login chosen before, null when there is none */
  access: AccessRequest | null;
}>();

/** `save` carries the login, null to leave SSH as it is */
const emit = defineEmits<{ back: []; save: [access: AccessRequest | null] }>();

const userName = ref(props.access?.userName ?? '');
const password = ref(props.access?.password ?? '');
const error = ref<string | null>(null);

/**
 * Checks the login and hands it over.
 *
 * @returns {void}
 */
function save(): void {
  const access = { userName: userName.value, password: password.value };
  error.value = accessProblem(access);
  if (error.value === null) {
    emit('save', access);
  }
}
</script>

<template>
  <form novalidate @submit.prevent="save">
    <StepHeader title="SSH login" back-label="Back" @back="$emit('back')" />
    <div class="fields">
      <p class="note">
        Optional, for access with a terminal in your network. The account gets administrator rights.
      </p>
      <TextField
        v-model="userName"
        label="User name"
        name="username"
        autocomplete="username"
        hint="Lower case, for example anna"
      />
      <TextField
        v-model="password"
        label="Password"
        name="new-password"
        autocomplete="new-password"
        secret
        hint="At least 8 characters"
      />
      <p v-if="error" class="error" role="alert">{{ error }}</p>
      <VAButton type="submit" variant="accent" class="action">Use this login</VAButton>
      <VAButton v-if="access" class="action" @click="$emit('save', null)">
        Leave out SSH login
      </VAButton>
    </div>
  </form>
</template>

<style scoped>
.fields {
  display: flex;
  flex-direction: column;
  gap: var(--va-space-3);
  padding: var(--va-space-3) var(--va-space-2);
}

.note {
  color: var(--ink-mid);
}

.error {
  padding: var(--va-space-1-5);
  border: var(--va-border-accent);
  color: var(--accent);
}

.action {
  height: var(--va-target-touch);
  font-size: var(--va-data-size);
}
</style>
