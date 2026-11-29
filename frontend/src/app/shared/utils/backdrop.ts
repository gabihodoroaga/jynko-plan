/**
 * PLAN-19: an overlay backdrop should only dismiss its panel when the primary
 * mouse button is pressed *on the backdrop itself*. Using `click` is wrong:
 * a press inside the panel followed by a release on the backdrop (e.g. while
 * selecting text) dispatches `click` on their common ancestor, the backdrop.
 */
export function isBackdropMouseDown(event: Pick<MouseEvent, 'target' | 'currentTarget' | 'button'>): boolean {
  return event.button === 0 && event.target !== null && event.target === event.currentTarget;
}
