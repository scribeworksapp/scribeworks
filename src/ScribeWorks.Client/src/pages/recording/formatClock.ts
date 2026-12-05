// HH:MM:SS for the player clock and the transcript times; non-finite input (NaN before metadata loads) shows 00:00:00.
// Plain arithmetic on seconds, no Date.
export function formatClock(totalSeconds: number): string {
  const whole = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(Math.floor(whole / 3600))}:${pad(Math.floor((whole % 3600) / 60))}:${pad(whole % 60)}`;
}
