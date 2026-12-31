export type PhonePlatform = 'ios' | 'android';

/**
 * Detects the phone or tablet the page runs on.
 *
 * @returns {PhonePlatform | null} - Platform, null on a computer
 */
export function phonePlatform(): PhonePlatform | null {
  const agent = navigator.userAgent;
  // iPads identify as a Mac, only the touch points tell them apart
  if (/iPhone|iPad|iPod/.test(agent) || (/Macintosh/.test(agent) && navigator.maxTouchPoints > 1)) {
    return 'ios';
  }
  return /Android/.test(agent) ? 'android' : null;
}

/**
 * Returns whether the page was opened from the home screen.
 *
 * @returns {boolean} - True when it runs as its own app
 */
export function isHomeScreenApp(): boolean {
  return window.matchMedia('(display-mode: standalone)').matches;
}
