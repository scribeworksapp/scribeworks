import { describe, expect, it } from 'vitest';
import { pickBanner } from './pickBanner';

describe('pickBanner', () => {
  it('pickBanner: failed beats needs beats suggestion', () => {
    const notices = [
      { tone: 'suggestion' as const, id: 's' },
      { tone: 'needs' as const, id: 'n' },
      { tone: 'failed' as const, id: 'f' },
    ];
    expect(pickBanner(notices).banner?.id).toBe('f');
    expect(pickBanner(notices.filter((n) => n.id !== 'f')).banner?.id).toBe('n');
    expect(pickBanner(notices.filter((n) => n.id === 's')).banner?.id).toBe('s');
  });

  it('pickBanner: the rest keep their order', () => {
    const notices = [
      { tone: 'suggestion' as const, id: 's1' },
      { tone: 'needs' as const, id: 'n1' },
      { tone: 'failed' as const, id: 'f1' },
      { tone: 'needs' as const, id: 'n2' },
      { tone: 'failed' as const, id: 'f2' },
    ];
    const { banner, rest } = pickBanner(notices);
    expect(banner?.id).toBe('f1');
    expect(rest.map((n) => n.id)).toEqual(['f2', 'n1', 'n2', 's1']);
  });

  it('has no banner for no notices', () => {
    expect(pickBanner([])).toEqual({ banner: undefined, rest: [] });
  });
});
