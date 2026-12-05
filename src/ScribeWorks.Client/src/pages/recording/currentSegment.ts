// Index of the segment playing at timeMs: the last one whose startMs is at or
// before it, found by binary search. -1 before the first segment starts.
export function currentSegment(segments: { startMs: number }[], timeMs: number): number {
  let low = 0;
  let high = segments.length - 1;
  let found = -1;
  while (low <= high) {
    const mid = (low + high) >> 1;
    if (segments[mid].startMs <= timeMs) {
      found = mid;
      low = mid + 1;
    } else {
      high = mid - 1;
    }
  }
  return found;
}
