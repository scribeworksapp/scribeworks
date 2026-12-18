// The colour rule for tags, shared by the web and the phone. The server stores only the code a person picked;
// both clients work out the same light and dark shades from it, so the name reads at 5:1 or better on either.

type Rgb = [number, number, number];

export const SUGGESTED_TAG_COLOURS: readonly { hex: string; name: string }[] = [
  { hex: '#6b6560', name: 'Grey' },
  { hex: '#a0622d', name: 'Brown' },
  { hex: '#7d8a1f', name: 'Olive' },
  { hex: '#1f8a83', name: 'Teal' },
  { hex: '#1b86b5', name: 'Cyan' },
  { hex: '#5562d6', name: 'Indigo' },
  { hex: '#8a4fd0', name: 'Violet' },
  { hex: '#c23a9b', name: 'Pink' },
];

export type TagShade = { background: string; text: string; border: string };

const CODE = /^#?([0-9a-f]{6})$/i;
const MIN_CONTRAST = 5;
const BORDER_SHARE = 0.28;
const LIGHT_GROUND: Rgb = [255, 255, 255];
const DARK_GROUND: Rgb = [30, 26, 23];

// "1D76DB" and "#1D76DB" both give "#1d76db"; anything else gives null.
export function parseTagColour(text: string): string | null {
  const match = CODE.exec(text.trim());
  return match ? `#${match[1].toLowerCase()}` : null;
}

// The first suggestion that has been used the fewest times.
export function leastUsedTagColour(used: readonly string[]): string {
  const counts = SUGGESTED_TAG_COLOURS.map(
    ({ hex }) => used.filter((code) => code.toLowerCase() === hex).length,
  );
  return SUGGESTED_TAG_COLOURS[counts.indexOf(Math.min(...counts))].hex;
}

// Any hue, at a fixed lightness and saturation.
export function randomTagColour(random: () => number = Math.random): string {
  const hue = random() * 360;
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    return Math.round(255 * (0.45 - 0.65 * 0.45 * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
  };
  return toHex([channel(0), channel(8), channel(4)]);
}

export function tagShades(hex: string): { light: TagShade; dark: TagShade } {
  const colour = toRgb(parseTagColour(hex) ?? SUGGESTED_TAG_COLOURS[0].hex);
  return {
    light: shade(colour, LIGHT_GROUND, 0.18, [0, 0, 0]),
    dark: shade(colour, DARK_GROUND, 0.26, [255, 255, 255]),
  };
}

function shade(colour: Rgb, ground: Rgb, keep: number, towards: Rgb): TagShade {
  const background = mix(colour, ground, 1 - keep);
  let text = colour;
  for (let step = 0; step <= 50; step++) {
    text = mix(colour, towards, step / 50);
    if (contrast(text, background) >= MIN_CONTRAST) break;
  }
  return {
    background: toHex(background),
    text: toHex(text),
    border: toHex(mix(background, text, BORDER_SHARE)),
  };
}

function toRgb(hex: string): Rgb {
  return [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as Rgb;
}

function toHex(colour: Rgb): string {
  return `#${colour.map((x) => x.toString(16).padStart(2, '0')).join('')}`;
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return a.map((x, i) => Math.floor(x * (1 - t) + b[i] * t + 0.5)) as Rgb;
}

function luminance(colour: Rgb): number {
  const [r, g, b] = colour.map((x) => {
    const v = x / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: Rgb, b: Rgb): number {
  const [high, low] = [luminance(a), luminance(b)].sort((m, n) => n - m);
  return (high + 0.05) / (low + 0.05);
}
