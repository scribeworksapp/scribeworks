// The arithmetic of dragging a row to a new place. Plain numbers, so it runs on the UI thread as well.

// The row under the middle of the dragged row, after it moved `dy` from its place. Always a valid index.
export function dropIndex(from: number, dy: number, heights: readonly number[]): number {
  'worklet';
  let top = 0;
  for (let i = 0; i < from; i += 1) top += heights[i] ?? 0;
  const middle = top + (heights[from] ?? 0) / 2 + dy;
  let edge = 0;
  for (let i = 0; i < heights.length; i += 1) {
    edge += heights[i] ?? 0;
    if (middle < edge) return i;
  }
  return Math.max(heights.length - 1, 0);
}

// How far a row that isn't dragged moves out of the way while row `from` is held over row `over`.
export function shiftFor(index: number, from: number, over: number, heldHeight: number): number {
  'worklet';
  if (from < over && index > from && index <= over) return -heldHeight;
  if (from > over && index < from && index >= over) return heldHeight;
  return 0;
}
