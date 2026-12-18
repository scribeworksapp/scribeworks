import { describe, expect, it } from 'vitest';
import {
  SUGGESTED_TAG_COLOURS,
  leastUsedTagColour,
  parseTagColour,
  randomTagColour,
  tagShades,
} from './tagColours';

// The four values the mock-up's `shades` gives for each colour in W2c: light background and text, dark background and text.
const W2C: Record<string, [string, string, string, string]> = {
  '#5562d6': ['#e0e3f8', '#4954b8', '#2c2d49', '#929be5'],
  '#e36209': ['#fae3d3', '#9f4506', '#512d13', '#eb9153'],
  '#ffff00': ['#ffffd1', '#707000', '#595611', '#ffff00'],
  '#ffffff': ['#ffffff', '#6b6b6b', '#595653', '#ffffff'],
  '#000000': ['#d1d1d1', '#000000', '#161311', '#858585'],
  '#b60205': ['#f2d1d2', '#b20205', '#461412', '#d97b7d'],
};

function channel(code: string, i: number): number {
  const v = parseInt(code.slice(1 + i * 2, 3 + i * 2), 16) / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}
function luminance(code: string): number {
  return 0.2126 * channel(code, 0) + 0.7152 * channel(code, 1) + 0.0722 * channel(code, 2);
}
function contrast(a: string, b: string): number {
  const [high, low] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (high + 0.05) / (low + 0.05);
}

describe('tagShades', () => {
  it.each(Object.entries(W2C))('gives the mock-up values for %s', (hex, [lb, lt, db, dt]) => {
    const { light, dark } = tagShades(hex);
    expect([light.background, light.text, dark.background, dark.text]).toEqual([lb, lt, db, dt]);
  });

  it('mixes 28% of the text into the background for the border', () => {
    const { light, dark } = tagShades('#5562d6');
    expect(light.border).toBe('#b6bbe6');
    expect(dark.border).toBe('#494c75');
  });

  it('accepts a code without # and falls back to the first suggestion for bad input', () => {
    expect(tagShades('1d76db')).toEqual(tagShades('#1d76db'));
    for (const bad of ['', 'red', '#12345']) {
      expect(tagShades(bad)).toEqual(tagShades(SUGGESTED_TAG_COLOURS[0].hex));
      expect(JSON.stringify(tagShades(bad))).not.toContain('NaN');
    }
  });

  it('reads at 5:1 or better in both themes for 217 colours from an RGB grid, extremes included', () => {
    const colours = ['#ffff00'];
    const steps = [0, 51, 102, 153, 204, 255];
    for (const r of steps)
      for (const g of steps)
        for (const b of steps)
          colours.push(`#${[r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('')}`);
    expect(colours).toHaveLength(217);
    expect(colours).toContain('#ffffff');
    expect(colours).toContain('#000000');
    for (const hex of colours) {
      const { light, dark } = tagShades(hex);
      expect(contrast(light.text, light.background), `${hex} light`).toBeGreaterThanOrEqual(5);
      expect(contrast(dark.text, dark.background), `${hex} dark`).toBeGreaterThanOrEqual(5);
    }
  });
});

describe('parseTagColour', () => {
  it.each([
    ['1D76DB', '#1d76db'],
    ['#1D76DB', '#1d76db'],
    ['  #1d76db ', '#1d76db'],
  ])('reads %s', (text, expected) => expect(parseTagColour(text)).toBe(expected));

  it.each(['', '#', '#c23a9', '#c23a9bb', '#gggggg', '1d76d', 'red'])('refuses "%s"', (text) =>
    expect(parseTagColour(text)).toBeNull(),
  );
});

describe('leastUsedTagColour', () => {
  it('gives the first suggestion when nothing is used', () =>
    expect(leastUsedTagColour([])).toBe('#6b6560'));

  it('skips suggestions that are used and takes the first with the fewest uses', () => {
    expect(leastUsedTagColour(['#6b6560', '#a0622d'])).toBe('#7d8a1f');
    const all = SUGGESTED_TAG_COLOURS.map((c) => c.hex);
    expect(leastUsedTagColour([...all, '#6b6560'])).toBe('#a0622d');
  });

  it('ignores other colours and letter case', () =>
    expect(leastUsedTagColour(['#123456', '#6B6560'])).toBe('#a0622d'));
});

describe('randomTagColour', () => {
  it('gives a lower-case code and follows the random source', () => {
    expect(randomTagColour(() => 0)).toMatch(/^#[0-9a-f]{6}$/);
    expect(randomTagColour(() => 0)).not.toBe(randomTagColour(() => 0.5));
  });

  it('is a code parseTagColour accepts', () =>
    expect(parseTagColour(randomTagColour())).not.toBeNull());
});

describe('SUGGESTED_TAG_COLOURS', () => {
  it('has the eight, in order', () =>
    expect(SUGGESTED_TAG_COLOURS.map((c) => c.name)).toEqual([
      'Grey',
      'Brown',
      'Olive',
      'Teal',
      'Cyan',
      'Indigo',
      'Violet',
      'Pink',
    ]));
});
