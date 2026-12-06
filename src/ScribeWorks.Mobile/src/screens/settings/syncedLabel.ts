// "just now", "2 min ago", "3 h ago", "5 d ago": how long ago the phone last synced the vocabulary. The phone formats
// it from its own clock, because `syncedAt` is the phone's own time.
export function syncedLabel(syncedAt: string, now: number = Date.now()): string {
  const then = Date.parse(syncedAt);
  if (Number.isNaN(then)) return 'never';
  const minutes = Math.max(0, Math.floor((now - then) / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  return `${Math.floor(hours / 24)} d ago`;
}
