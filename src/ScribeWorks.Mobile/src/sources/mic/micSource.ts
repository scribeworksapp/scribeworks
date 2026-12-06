const pad = (n: number, width = 2) => String(Math.trunc(Math.abs(n))).padStart(width, '0');

// ISO 8601 in the phone's own offset, e.g. 2026-12-05T07:15:00+07:00.
export function toIsoWithOffset(date: Date): string {
  const offset = -date.getTimezoneOffset();
  const sign = offset < 0 ? '-' : '+';
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `${sign}${pad(offset / 60)}:${pad(offset % 60)}`
  );
}
