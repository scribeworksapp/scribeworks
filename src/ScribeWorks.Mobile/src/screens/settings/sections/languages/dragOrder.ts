// The arithmetic and the bookkeeping of dragging a row to a new place. Plain numbers and objects, so it runs on the UI
// thread as well as under test.

// The row under the middle of the dragged row, after it moved `dy` from its place. Always a row of the list: `count`
// bounds it, because `heights` can still hold the entry of a row that was removed.
export function dropIndex(
  from: number,
  dy: number,
  heights: readonly number[],
  count: number,
): number {
  'worklet';
  let top = 0;
  for (let i = 0; i < from; i += 1) top += heights[i] ?? 0;
  const middle = top + (heights[from] ?? 0) / 2 + dy;
  let edge = 0;
  for (let i = 0; i < count; i += 1) {
    edge += heights[i] ?? 0;
    if (middle < edge) return i;
  }
  return Math.max(count - 1, 0);
}

// How far a row that isn't dragged moves out of the way while row `from` is held over row `over`.
export function shiftFor(index: number, from: number, over: number, heldHeight: number): number {
  'worklet';
  if (from < over && index > from && index <= over) return -heldHeight;
  if (from > over && index < from && index >= over) return heldHeight;
  return 0;
}

// The part of the drag state that says which row is held and where.
export interface HeldState {
  active: { value: number };
  over: { value: number };
  y: { value: number };
  owner: { value: number };
}

// Nothing is held: every row is in its place.
export function clearDrag(state: HeldState): void {
  'worklet';
  state.owner.value = 0;
  state.active.value = -1;
  state.over.value = -1;
  state.y.value = 0;
}

// A drop. When the row lands in another place it returns that place and leaves the state alone: the rows stay where the
// drag put them until the list has rendered in the new order, and the caller then clears it with `clearDrag`. When the
// row lands where it was, nothing will render, so `settle` plays the held row back to its place and calls `done`,
// which clears the state.
export function releaseDrag(
  state: HeldState,
  from: number,
  settle: (done: () => void) => void,
): number | null {
  'worklet';
  const to = state.over.value;
  if (to !== from) return to;
  settle(() => {
    'worklet';
    clearDrag(state);
  });
  return null;
}
