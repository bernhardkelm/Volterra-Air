<script setup lang="ts">
import { computed, nextTick, reactive, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { AccessRequest, WifiConnectRequest, WifiSetupState } from '@volterra/types';
import { errorMessage } from '@/lib/api.js';
import { countryOptions, guessCountry } from '@/lib/countries.js';
import { HIDDEN_NETWORK, setupFormProblem, toConnectRequest } from '@/lib/setupForm.js';
import type { SetupForm } from '@/lib/setupForm.js';
import SectionHeader from '@/components/SectionHeader.vue';
import NetworkList from '@/components/setup/NetworkList.vue';
import NetworkStep from '@/components/setup/NetworkStep.vue';
import SshStep from '@/components/setup/SshStep.vue';

type Step = 'list' | 'network' | 'ssh';

const props = defineProps<{
  state: WifiSetupState;
  /** Address of the web UI once the device is in the network */
  deviceUrl: string;
  /** Sends the request, rejects with a readable error when the device refuses it */
  submit: (request: WifiConnectRequest) => Promise<void>;
}>();

const route = useRoute();
const router = useRouter();
const rootRef = ref<HTMLElement | null>(null);

const form = reactive<SetupForm>({
  networkId: '',
  hiddenName: '',
  password: '',
  country: props.state.country ?? guessCountry(props.state.countries),
  access: null,
});
const error = ref<string | null>(null);
const sending = ref(false);

const countries = computed(() => countryOptions(props.state.countries));
const network = computed(() => props.state.networks.find(({ id }) => id === form.networkId));
const isHidden = computed(() => form.networkId === HIDDEN_NETWORK);
const needsPassword = computed(
  () => isHidden.value || (network.value !== undefined && network.value.security !== 'open'),
);

/** The step is part of the URL, so the back gesture of the phone leads to the previous screen */
const step = computed<Step>(() => {
  // after a reload the URL still names a step, but the input is gone
  if (!isHidden.value && network.value === undefined) {
    return 'list';
  }
  const { step: name } = route.query;
  return name === 'network' || name === 'ssh' ? name : 'list';
});

watch(step, async () => {
  error.value = null;
  await nextTick();
  rootRef.value?.focus({ preventScroll: true });
  rootRef.value?.scrollIntoView({ block: 'start' });
});

/**
 * Opens a screen as a new history entry.
 *
 * @param {Step} next - Screen to open
 * @returns {void}
 */
function open(next: Step): void {
  void router.push({ query: { step: next } });
}

/**
 * Chooses a network and opens its screen. A password typed for another network is dropped.
 *
 * @param {string} networkId - Id from the scan or HIDDEN_NETWORK
 * @returns {void}
 */
function choose(networkId: string): void {
  if (networkId !== form.networkId) {
    form.networkId = networkId;
    form.password = '';
  }
  open('network');
}

/**
 * Takes over the SSH login and returns to the network.
 *
 * @param {AccessRequest | null} access - Login, null to leave SSH as it is
 * @returns {void}
 */
function saveAccess(access: AccessRequest | null): void {
  form.access = access;
  router.back();
}

/**
 * Checks the form and sends it.
 *
 * @returns {Promise<void>} - Resolves when done, a refusal is shown in the form
 */
async function send(): Promise<void> {
  error.value = setupFormProblem(form, props.state.networks);
  if (error.value !== null || sending.value) {
    return;
  }
  sending.value = true;
  try {
    await props.submit(toConnectRequest(needsPassword.value ? form : { ...form, password: '' }));
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <div ref="rootRef" class="setup-form" tabindex="-1">
    <template v-if="step === 'list'">
      <SectionHeader label="Choose your network" />
      <NetworkList :networks="state.networks" @choose="choose" />
    </template>
    <NetworkStep
      v-else-if="step === 'network'"
      v-model:hidden-name="form.hiddenName"
      v-model:password="form.password"
      v-model:country="form.country"
      :title="network?.name ?? 'Other network'"
      :device-url="deviceUrl"
      :hidden="isHidden"
      :needs-password="needsPassword"
      :countries="countries"
      :ssh-user-name="form.access?.userName ?? null"
      :error="error"
      :sending="sending"
      @back="router.back()"
      @ssh="open('ssh')"
      @submit="void send()"
    />
    <SshStep v-else :access="form.access" @back="router.back()" @save="saveAccess" />
  </div>
</template>

<style scoped>
/* focus target for the change between the steps, not an operable element */
.setup-form:focus {
  outline: none;
}
</style>
