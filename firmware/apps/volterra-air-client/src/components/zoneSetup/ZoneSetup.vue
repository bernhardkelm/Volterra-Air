<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { errorMessage } from '@/lib/api.js';
import { zoneIconId } from '@/lib/zonePresets.js';
import { ROUTE_NAME } from '@/router/routeNames.js';
import { useZoneDrafts } from '@/composables/useZoneDrafts.js';
import { useSpeakerDrafts } from '@/composables/useSpeakerDrafts.js';
import { useAnimationsStore } from '@/stores/animations.js';
import { useConnectionStore } from '@/stores/connection.js';
import { useOutputsStore } from '@/stores/outputs.js';
import { useZonesStore } from '@/stores/zones.js';
import AssignStep from '@/components/zoneSetup/AssignStep.vue';
import DoneStep from '@/components/zoneSetup/DoneStep.vue';
import LookStep from '@/components/zoneSetup/LookStep.vue';
import ZonesStep from '@/components/zoneSetup/ZonesStep.vue';
import SpeakersStep from '@/components/zoneSetup/SpeakersStep.vue';
import StepFrame from '@/components/zoneSetup/StepFrame.vue';

const STEPS = ['speakers', 'zones', 'look', 'assign', 'done'] as const;
type Step = (typeof STEPS)[number];

interface StepText {
  title: string;
  lead: string;
  next: string;
}

const TEXT: Readonly<Record<Step, StepText>> = {
  speakers: {
    title: 'Which speakers do you want to use?',
    lead: 'Switch off what should never play, a laptop or a TV for example.',
    next: 'Continue',
  },
  zones: {
    title: 'Where do you listen?',
    lead: 'Choose up to three zones. Each one gets its own knob and display.',
    next: 'Continue',
  },
  look: {
    title: 'Make them yours',
    lead: 'The display of a zone shows its icon while the zone is off.',
    next: 'Continue',
  },
  assign: {
    title: 'Which speaker is where?',
    lead: 'A zone can have several speakers, they play together.',
    next: 'Finish',
  },
  done: {
    title: 'Your zones are ready',
    lead: 'You can change all of this later in the settings.',
    next: 'Open Volterra Air',
  },
};

const route = useRoute();
const router = useRouter();
const animationsStore = useAnimationsStore();
const connection = useConnectionStore();
const outputsStore = useOutputsStore();
const zonesStore = useZonesStore();

/** True when the device was set up before, the screens then start from its zones */
const isEdit = ref(connection.appState?.zonesReady === true);
const saved = ref(false);
const saving = ref(false);
const error = ref<string | null>(null);

const { zones, isFull, load, toggle, addOther } = useZoneDrafts();
load(zonesStore.zones);
const speakers = useSpeakerDrafts(zones, isEdit);
const usedSpeakers = speakers.usedSpeakers;

/** The step is part of the URL, so the back gesture of the phone leads to the previous screen */
const step = computed<Step>(() => {
  if (saved.value) {
    return 'done';
  }
  const wanted = STEPS.find((name) => name === route.query.step) ?? 'speakers';
  // after a reload the URL still names a step, but the input is gone
  const reachable = wanted === 'speakers' || wanted === 'zones' || zones.value.length > 0;
  return reachable && wanted !== 'done' ? wanted : 'speakers';
});
const position = computed(() => STEPS.indexOf(step.value) + 1);
const backLabel = computed(() => {
  if (step.value === 'done') {
    return undefined;
  }
  if (step.value === 'speakers') {
    return isEdit.value ? 'Cancel' : undefined;
  }
  return 'Back';
});

watch(
  [step, zones],
  () => {
    error.value = null;
  },
  { deep: true },
);

/**
 * Leads to the previous screen, or out of the setup from the first one.
 *
 * @returns {void}
 */
function back(): void {
  const previous = STEPS[STEPS.indexOf(step.value) - 1];
  void (previous === undefined
    ? router.push({ name: ROUTE_NAME.SETTINGS })
    : router.push({ query: { step: previous } }));
}

/**
 * Stores everything on the device.
 *
 * @returns {Promise<void>} - Resolves when done, a refusal is shown on the screen
 */
async function save(): Promise<void> {
  if (saving.value) {
    return;
  }
  saving.value = true;
  error.value = null;
  try {
    await zonesStore.saveZones({
      ignoredOutputIds: speakers.ignoredIds(),
      zones: zones.value.map((zone) => ({
        encoderIndex: zone.encoderIndex,
        name: zone.name.trim(),
        iconId: zoneIconId(zone.iconId, zone.encoderIndex, animationsStore.animations),
        outputIds: speakers.outputIdsOf(zone),
      })),
    });
    saved.value = true;
  } catch (err) {
    error.value = errorMessage(err);
  } finally {
    saving.value = false;
  }
}

/**
 * Checks the screen and leads to the next one.
 *
 * @returns {void}
 */
function next(): void {
  if (step.value === 'done') {
    void router.replace({ name: ROUTE_NAME.ZONES });
    return;
  }
  if (step.value === 'assign') {
    void save();
    return;
  }
  if (step.value === 'look' && zones.value.some(({ name }) => name.trim() === '')) {
    error.value = 'Give every zone a name';
    return;
  }
  void router.push({ query: { step: STEPS[STEPS.indexOf(step.value) + 1] } });
}
</script>

<template>
  <StepFrame
    :key="step"
    :step="position"
    :steps="STEPS.length"
    :title="TEXT[step].title"
    :lead="TEXT[step].lead"
    :next-label="saving ? 'Saving…' : TEXT[step].next"
    :next-disabled="step === 'zones' && zones.length === 0"
    :back-label="backLabel"
    :busy="saving"
    :error="error"
    @back="back()"
    @next="next()"
  >
    <SpeakersStep
      v-if="step === 'speakers'"
      :speakers="outputsStore.outputs"
      :is-used="speakers.isUsed"
      @use="speakers.setUsed"
    />
    <ZonesStep
      v-else-if="step === 'zones'"
      :zones="zones"
      :full="isFull"
      @toggle="toggle"
      @other="addOther()"
    />
    <LookStep v-else-if="step === 'look'" v-model="zones" />
    <AssignStep
      v-else-if="step === 'assign'"
      :speakers="usedSpeakers"
      :zones="zones"
      :is-assigned="speakers.isAssigned"
      @toggle="speakers.toggleZone"
    />
    <DoneStep v-else :zones="zonesStore.zones" :speakers="outputsStore.outputs" />
  </StepFrame>
</template>
