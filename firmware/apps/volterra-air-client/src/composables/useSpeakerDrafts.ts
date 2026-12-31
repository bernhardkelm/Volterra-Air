import { computed, ref } from 'vue';
import type { Ref } from 'vue';
import type { OwnToneOutput } from '@volterra/types';
import type { ZoneDraft } from '@/composables/useZoneDrafts.js';
import { isUnlikelySpeaker, suggestZone } from '@/lib/speakerSuggestions.js';
import { useOutputsStore } from '@/stores/outputs.js';
import { useZonesStore } from '@/stores/zones.js';

/**
 * Holds which speakers are used and in which zone they stand. Speakers keep appearing while the
 * setup runs, so only the choices of the user are stored and the rest is suggested.
 *
 * @param {Readonly<Ref<ZoneDraft[]>>} zones - Chosen zones
 * @param {Readonly<Ref<boolean>>} isEdit - True when the device was set up before
 * @returns {object} - Speakers, choices and actions, see the members
 */
export function useSpeakerDrafts(
  zones: Readonly<Ref<ZoneDraft[]>>,
  isEdit: Readonly<Ref<boolean>>,
) {
  const outputsStore = useOutputsStore();
  const zonesStore = useZonesStore();

  const usedChoice = ref(new Map<number, boolean>());
  // zone IDs, a knob can go to another zone while the setup runs
  const zoneChoice = ref(new Map<number, string | null>());

  /**
   * Returns whether a speaker is used.
   *
   * @param {OwnToneOutput} output - Speaker
   * @returns {boolean} - Choice of the user, else the device state or a suggestion
   */
  function isUsed(output: OwnToneOutput): boolean {
    const choice = usedChoice.value.get(output.id);
    if (choice !== undefined) {
      return choice;
    }
    return isEdit.value
      ? !outputsStore.ignoredOutputIds.includes(output.id)
      : !isUnlikelySpeaker(output);
  }

  /** Speakers offered for the zones */
  const usedSpeakers = computed(() => outputsStore.outputs.filter(isUsed));

  /**
   * Returns the speakers a zone has on the device.
   *
   * @param {ZoneDraft} zone - Zone
   * @returns {number[]} - OwnTone output IDs, empty for a new zone
   */
  function storedIds(zone: ZoneDraft): number[] {
    if (zone.isNew) {
      return [];
    }
    const stored = zonesStore.zones.find(({ encoderIndex }) => encoderIndex === zone.encoderIndex);
    return stored?.assignedOutputIds ?? [];
  }

  /**
   * Returns the zone of a speaker.
   *
   * @param {OwnToneOutput} output - Speaker
   * @returns {number | null} - Encoder index of the zone, null when it plays nowhere
   */
  function zoneOf(output: OwnToneOutput): number | null {
    const choice = zoneChoice.value.get(output.id);
    if (choice !== undefined) {
      return zones.value.find(({ id }) => id === choice)?.encoderIndex ?? null;
    }
    const stored = zones.value.find((zone) => storedIds(zone).includes(output.id));
    return stored?.encoderIndex ?? suggestZone(output.name, zones.value);
  }

  /**
   * Switches a speaker on or off.
   *
   * @param {number} outputId - OwnTone output ID
   * @param {boolean} used - False to hide it everywhere
   * @returns {void}
   */
  function setUsed(outputId: number, used: boolean): void {
    usedChoice.value.set(outputId, used);
  }

  /**
   * Returns whether a speaker stands in a zone.
   *
   * @param {number} encoderIndex - Encoder index of the zone
   * @param {number} outputId - OwnTone output ID
   * @returns {boolean} - True when it plays there
   */
  function isAssigned(encoderIndex: number, outputId: number): boolean {
    const output = outputsStore.outputs.find(({ id }) => id === outputId);
    return output !== undefined && zoneOf(output) === encoderIndex;
  }

  /**
   * Puts a speaker into a zone, out of the one before, or takes it out when it is there.
   *
   * @param {number} encoderIndex - Encoder index of the zone
   * @param {number} outputId - OwnTone output ID
   * @returns {void}
   */
  function toggleZone(encoderIndex: number, outputId: number): void {
    const zone = zones.value.find((candidate) => candidate.encoderIndex === encoderIndex);
    const leaves = zone === undefined || isAssigned(encoderIndex, outputId);
    zoneChoice.value.set(outputId, leaves ? null : zone.id);
  }

  /**
   * Keeps the IDs of speakers that are not in the network right now, no screen shows them.
   *
   * @param {number[]} ids - OwnTone output IDs
   * @returns {number[]} - IDs without a known speaker
   */
  function absent(ids: number[]): number[] {
    return ids.filter((id) => !outputsStore.outputs.some((output) => output.id === id));
  }

  /**
   * Lists the speakers to hide.
   *
   * @returns {number[]} - OwnTone output IDs
   */
  function ignoredIds(): number[] {
    const hidden = outputsStore.outputs.filter((output) => !isUsed(output));
    return [...absent(outputsStore.ignoredOutputIds), ...hidden.map(({ id }) => id)];
  }

  /**
   * Lists the speakers of a zone.
   *
   * @param {ZoneDraft} zone - Zone
   * @returns {number[]} - OwnTone output IDs
   */
  function outputIdsOf(zone: ZoneDraft): number[] {
    const here = usedSpeakers.value.filter((output) => zoneOf(output) === zone.encoderIndex);
    // the device accepts no speaker that is hidden and in a zone
    const away = absent(storedIds(zone)).filter(
      (id) => !outputsStore.ignoredOutputIds.includes(id),
    );
    return [...away, ...here.map(({ id }) => id)];
  }

  return { isUsed, usedSpeakers, isAssigned, setUsed, toggleZone, ignoredIds, outputIdsOf };
}
