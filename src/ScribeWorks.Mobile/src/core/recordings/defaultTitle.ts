const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const isoWithOffset = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;

// "<Source> · <d MMM HH:mm>" in the recording's own offset, e.g. "Plaud · 5 Dec 07:15" (D16).
export function defaultTitle(sourceName: string, recordedAt: string): string {
  const match = isoWithOffset.exec(recordedAt);
  if (!match) throw new Error(`recordedAt is not an ISO 8601 date-time: ${recordedAt}`);
  const [, , month, day, hour, minute] = match;
  return `${sourceName} · ${Number(day)} ${months[Number(month) - 1]} ${hour}:${minute}`;
}

const automatic = /^[^·]+ · \d{1,2} [A-Z][a-z]{2} \d{2}:\d{2}$/;

// True for a name defaultTitle gives: nobody chose it. The server's AutomaticTitle.cs keeps the same pattern.
export function isAutomaticTitle(title: string): boolean {
  return automatic.test(title.trim());
}
