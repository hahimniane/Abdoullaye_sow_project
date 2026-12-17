/** The narrowest a pop-up list may be: a country name and its code never wrap in it. */
export const DROPDOWN_MIN_WIDTH = 260;

/**
 * Where a pop-up list sits: as wide as the field it opens from, but at least 260px (or the screen less
 * 16px when that is narrower), and slid left as far as needed to stay on the screen.
 */
export function dropdownBox(fieldLeft: number, fieldWidth: number, viewportWidth: number, minWidth = DROPDOWN_MIN_WIDTH): { left: number; width: number } {
  const room = Math.max(0, viewportWidth - 16);
  const width = Math.min(Math.max(fieldWidth, minWidth), room);
  const left = Math.max(8, Math.min(fieldLeft, viewportWidth - width - 8));
  return { left, width };
}
