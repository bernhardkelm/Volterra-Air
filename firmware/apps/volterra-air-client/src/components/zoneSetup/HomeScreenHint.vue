<script setup lang="ts">
import { isHomeScreenApp, phonePlatform } from '@/lib/homeScreen.js';
import type { PhonePlatform } from '@/lib/homeScreen.js';

const STEPS: Readonly<Record<PhonePlatform, readonly string[]>> = {
  ios: [
    'Tap the share symbol. If you do not see it, tap the three dots next to the address first.',
    'Scroll down and tap “Add to Home Screen”.',
    'Tap “Add”.',
  ],
  android: [
    'Open the browser menu, the three dots next to the address.',
    'Tap “Add to Home screen”.',
    'Confirm with “Add” or “Install”.',
  ],
};

// browsers offer no install prompt to a page served over http, only their own menu works
const platform = isHomeScreenApp() ? null : phonePlatform();
</script>

<template>
  <section v-if="platform" class="hint" aria-labelledby="home-screen-title">
    <img class="hint-icon" src="/favicon/apple-touch-icon.png" alt="" />
    <div class="hint-text">
      <h2 id="home-screen-title" class="hint-title">Put it on your home screen</h2>
      <p>Then Volterra opens like an app, one tap away.</p>
      <ol class="hint-steps">
        <li v-for="text in STEPS[platform]" :key="text">{{ text }}</li>
      </ol>
    </div>
  </section>
</template>

<style scoped>
.hint {
  display: flex;
  gap: var(--va-space-2);
  margin: var(--va-space-3) var(--va-space-2) 0;
  padding: var(--va-space-2);
  border: var(--va-border-accent);
  background: var(--accent-bg);
}

.hint-icon {
  width: var(--va-target-touch);
  height: var(--va-target-touch);
  border-radius: calc(var(--va-space-unit) * 1.25);
}

.hint-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: var(--va-space-half);
}

.hint-title {
  font-size: var(--va-title-size);
  font-weight: var(--va-weight-bold);
}

.hint-steps {
  display: flex;
  flex-direction: column;
  gap: var(--va-space-half);
  margin-top: var(--va-space-half);
  padding-left: var(--va-space-2);
}
</style>
