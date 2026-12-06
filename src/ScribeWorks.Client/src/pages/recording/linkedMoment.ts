// The second an agent's link asks W2 to open at (?t=872): whole non-negative seconds only, clamped to the recording's
// length. Anything else (missing, "abc", "-5", "1.5", "1e3") means no linked moment.
export function linkedMoment(raw: string | null, durationMs: number): number | null {
  if (raw === null || !/^\d+$/.test(raw)) return null;
  const last = Math.max(0, Math.floor(durationMs / 1000));
  return Math.min(Number(raw), last);
}
