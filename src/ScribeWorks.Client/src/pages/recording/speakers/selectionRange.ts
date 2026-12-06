// Shift-click: every line between the anchor and the clicked line, both included, in the order the lines are shown.
// order holds the segment indexes in view order. A line that isn't shown leaves just the clicked one.
export function selectionRange(order: number[], anchor: number, clicked: number): number[] {
  const from = order.indexOf(anchor);
  const to = order.indexOf(clicked);
  if (from < 0 || to < 0) return [clicked];
  return order.slice(Math.min(from, to), Math.max(from, to) + 1);
}
