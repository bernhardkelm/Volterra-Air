import { readonly, ref } from 'vue';
import type { Ref } from 'vue';

/** Explicit colour scheme chosen by the user, overriding the system preference. */
export type ThemeOverride = 'light' | 'dark';

const STORAGE_KEY = 'va-theme';

const override = ref<ThemeOverride | null>(null);
let initialised = false;

/**
 * Reads the stored override. Storage access throws when site data is blocked.
 *
 * @returns {ThemeOverride | null} - Stored override, or null to follow the system
 */
function readOverride(): ThemeOverride | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === 'light' || stored === 'dark' ? stored : null;
  } catch {
    return null;
  }
}

/**
 * Persists the override, or removes it when following the system. A blocked storage keeps the
 * choice for this page load only.
 *
 * @param {ThemeOverride | null} value - Override to store, null to remove it
 * @returns {void}
 */
function writeOverride(value: ThemeOverride | null): void {
  try {
    if (value === null) {
      localStorage.removeItem(STORAGE_KEY);
    } else {
      localStorage.setItem(STORAGE_KEY, value);
    }
  } catch {
    // storage blocked, nothing to persist to
  }
}

/**
 * Writes the override to the root element. Without one, `data-theme` is removed so the
 * `prefers-color-scheme` rules in tokens.css apply; tokens.css also sets `color-scheme`
 * per theme, so native controls follow.
 *
 * @returns {void}
 */
function applyToRoot(): void {
  const root = document.documentElement;
  if (override.value === null) {
    root.removeAttribute('data-theme');
  } else {
    root.setAttribute('data-theme', override.value);
  }
}

/**
 * Applies the stored theme. Runs once, later calls are no-ops; call it before mounting so the
 * first paint uses the right theme.
 *
 * @returns {void}
 */
export function initTheme(): void {
  if (initialised) {
    return;
  }
  initialised = true;
  override.value = readOverride();
  applyToRoot();
}

/**
 * Exposes the user's theme choice and a setter for it.
 *
 * @returns {{ override: Readonly<Ref<ThemeOverride | null>>, setOverride: (value: ThemeOverride | null) => void }} - Theme state
 */
export function useTheme(): {
  override: Readonly<Ref<ThemeOverride | null>>;
  setOverride: (value: ThemeOverride | null) => void;
} {
  initTheme();

  /**
   * Stores an explicit scheme, or drops the override so the system preference applies again.
   *
   * @param {ThemeOverride | null} value - Scheme to force, null to follow the system
   * @returns {void}
   */
  function setOverride(value: ThemeOverride | null): void {
    override.value = value;
    writeOverride(value);
    applyToRoot();
  }

  return { override: readonly(override), setOverride };
}
