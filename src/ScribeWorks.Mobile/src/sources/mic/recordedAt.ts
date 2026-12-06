const pad = (n: number) => String(n).padStart(2, '0');

// ISO 8601 in the phone's own offset, e.g. 2026-12-05T07:15:00+07:00 (`+00:00` for UTC).
export function recordedAt(startedAtMs: number, utcOffsetMinutes: number): string {
  const local = new Date(startedAtMs + utcOffsetMinutes * 60_000);
  const sign = utcOffsetMinutes < 0 ? '-' : '+';
  const abs = Math.abs(utcOffsetMinutes);
  return (
    `${local.getUTCFullYear()}-${pad(local.getUTCMonth() + 1)}-${pad(local.getUTCDate())}` +
    `T${pad(local.getUTCHours())}:${pad(local.getUTCMinutes())}:${pad(local.getUTCSeconds())}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}
