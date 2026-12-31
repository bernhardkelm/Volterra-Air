import { onMounted } from 'vue';
import { useAnimationsStore } from '@/stores/animations.js';
import { useConnectionStore } from '@/stores/connection.js';
import { useOutputsStore } from '@/stores/outputs.js';
import { useSystemStore } from '@/stores/system.js';
import { useUpdateStore } from '@/stores/update.js';

/**
 * Connects to the server once the calling component is mounted and routes every server push
 * into its domain store. Call it from the app shell or a standalone view, not from both at once.
 *
 * @returns {void}
 */
export function useServerSync(): void {
  const connection = useConnectionStore();
  const outputsStore = useOutputsStore();
  const systemStore = useSystemStore();
  const animationsStore = useAnimationsStore();
  const updateStore = useUpdateStore();

  onMounted(() => {
    connection.connect({
      onOpen() {
        // server re-pushes state, outputs and status after connect, drop pre-disconnect copies
        outputsStore.applyOutputs([]);
        systemStore.applyStatus(null);
        // the library is not pushed on connect, and changes during the outage were missed
        animationsStore.fetchAnimations().catch(connection.reportError);
      },
      onMessage(msg) {
        switch (msg.type) {
          case 'outputs':
            outputsStore.applyOutputs(msg.payload);
            break;
          case 'status':
            systemStore.applyStatus(msg.payload);
            break;
          case 'update':
            updateStore.applyStatus(msg.payload);
            break;
          case 'animations':
            animationsStore.applyLibrary(msg.payload);
            break;
        }
      },
    });
  });
}
