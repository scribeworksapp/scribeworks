export const BAR_COUNT = 34;

// The loudest level (percent) heard in each of BAR_COUNT equal slices of a part, or null for a slice not read yet.
export function levelBars(levels: number[], samplesPerPart: number): (number | null)[] {
  const perBar = samplesPerPart / BAR_COUNT;
  return Array.from({ length: BAR_COUNT }, (_, bar) => {
    const slice = levels.slice(Math.floor(bar * perBar), Math.floor((bar + 1) * perBar));
    return slice.length === 0 ? null : Math.max(...slice);
  });
}
