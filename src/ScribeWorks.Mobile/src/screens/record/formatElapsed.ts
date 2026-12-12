// "12:47", or "1:02:03" past an hour.
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`;
}

// Recorder metering is dB, -160 (silence) to 0; the meter shows -60..0 as 0..1.
export function meterLevel(db: number | undefined): number {
  if (db === undefined) return 0;
  return Math.min(1, Math.max(0, (db + 60) / 60));
}

// The record screen's level. Squared, because speech near the phone peaks close to 0 dB: on meterLevel's straight line
// every bar of it sits at the top.
export function recordLevel(db: number | undefined): number {
  return meterLevel(db) ** 2;
}
