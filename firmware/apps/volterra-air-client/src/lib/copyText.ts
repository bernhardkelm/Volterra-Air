/**
 * Copies a text to the clipboard. The page is served over http, where browsers offer no clipboard
 * API, so it copies the selection of a temporary field and returns the focus. Call it from a click.
 *
 * @param {string} text - Text to copy
 * @returns {boolean} - False when the browser refused
 */
export function copyText(text: string): boolean {
  const focused = document.activeElement;
  const field = document.createElement('textarea');
  field.value = text;
  field.readOnly = true;
  field.style.position = 'fixed';
  field.style.opacity = '0';
  document.body.append(field);
  field.select();
  field.setSelectionRange(0, text.length);
  const copied = document.execCommand('copy');
  field.remove();
  if (focused instanceof HTMLElement) {
    focused.focus({ preventScroll: true });
  }
  return copied;
}
