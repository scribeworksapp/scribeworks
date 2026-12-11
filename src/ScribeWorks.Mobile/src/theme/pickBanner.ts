export type BannerTone = 'failed' | 'needs' | 'suggestion';

// Failed first, then needs you, then a suggestion (SCR-1133 D3). Within a tone the order the notices came in stays.
const order: BannerTone[] = ['failed', 'needs', 'suggestion'];

export function pickBanner<T extends { tone: BannerTone }>(
  notices: T[],
): { banner?: T; rest: T[] } {
  const sorted = order.flatMap((tone) => notices.filter((notice) => notice.tone === tone));
  const [banner, ...rest] = sorted;
  return { banner, rest };
}
