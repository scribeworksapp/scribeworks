import { describe, expect, it, vi } from 'vitest';

vi.mock('react-native', () => ({ Platform: { select: (o: { default: string }) => o.default } }));

const { chromeText, fonts, numeric, radius, size, space, type } = await import('./tokens');

describe('tokens', () => {
  it('every type, space, radius and size value matches the design', () => {
    expect(type).toEqual({
      caption: { fontSize: 11, lineHeight: 14, fontFamily: fonts.semibold },
      meta: { fontSize: 12, lineHeight: 16, fontFamily: fonts.regular },
      small: { fontSize: 13, lineHeight: 18, fontFamily: fonts.regular },
      body: { fontSize: 15, lineHeight: 20, fontFamily: fonts.regular },
      transcript: { fontSize: 16, lineHeight: 22, fontFamily: fonts.regular },
      reading: { fontSize: 18, lineHeight: 28, fontFamily: fonts.regular },
      title: { fontSize: 18, lineHeight: 24, fontFamily: fonts.bold },
      screen: { fontSize: 22, lineHeight: 28, fontFamily: fonts.bold },
      display: { fontSize: 44, lineHeight: 52, fontFamily: 'monospace' },
    });
    expect(space).toEqual({ xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32, edge: 16, inset: 12 });
    expect(radius).toEqual({ card: 12, sheet: 20, pill: 999, control: 10 });
    expect(size).toEqual({
      listRow2: 58,
      listRow1: 48,
      settingsRow: 56,
      navBar: 52,
      navBarTabRoot: 56,
      tabBar: 58,
      chip: 32,
      button: 44,
      buttonSmall: 36,
      miniPlayer: 56,
      recordingTabs: 40,
      banner: 40,
      fab: 60,
      recordButton: 72,
      touchTarget: 44,
    });
    expect(chromeText).toEqual({ maxFontSizeMultiplier: 1.2 });
  });
});

describe('numeric', () => {
  it('asks for tabular digits and nothing else', () => {
    expect(numeric).toEqual({ fontVariant: ['tabular-nums'] });
  });
});
