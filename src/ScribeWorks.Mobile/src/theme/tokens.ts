import { Platform } from 'react-native';

// The Rubric palette (design/brand/tokens.json) for light and dark, plus the info and wait colours the status pills
// use (from the CSS variables of design/scr-2-v1/scr-2-v1-mockups.html). Token names match the web app's `--color-<name>`.
export type ThemeColors = {
  ground: string;
  panel: string;
  edge: string;
  edgeStrong: string;
  ink: string;
  inkDim: string;
  inkMuted: string;
  inkFaint: string;
  signal: string;
  signalInk: string;
  signalText: string;
  signalSoft: string;
  danger: string;
  dangerSoft: string;
  ok: string;
  okSoft: string;
  info: string;
  infoSoft: string;
  wait: string;
  waitSoft: string;
  // Speaker avatars: index 1 to 6 are the tints, 0 is the grey for the seventh speaker on. `fg` is the initials and ring.
  speakerTints: SpeakerTint[];
};

export type SpeakerTint = { bg: string; fg: string };

export const lightColors: ThemeColors = {
  ground: '#faf7f2',
  panel: '#ffffff',
  edge: '#e8e1d6',
  edgeStrong: '#d6ccbe',
  ink: '#1d1a17',
  inkDim: '#2f2a26',
  inkMuted: '#6b635a',
  inkFaint: '#756d64',
  signal: '#c8401e',
  signalInk: '#ffffff',
  signalText: '#b23517',
  signalSoft: '#fbe7df',
  danger: '#a3123a',
  dangerSoft: '#fbe4ea',
  ok: '#18794e',
  okSoft: '#e3f4ea',
  info: '#2f5d8a',
  infoSoft: '#e4edf6',
  wait: '#8a6100',
  waitSoft: '#f8efd6',
  speakerTints: [
    { bg: '#ebe8e3', fg: '#57514a' },
    { bg: '#d9eeec', fg: '#1d5e5a' },
    { bg: '#ebe4f6', fg: '#5b3f8f' },
    { bg: '#e9eed6', fg: '#4f5c17' },
    { bg: '#f1e6d8', fg: '#6a4824' },
    { bg: '#e3e7ee', fg: '#3b4a60' },
    { bg: '#f4e2ee', fg: '#7a2d63' },
  ],
};

export const darkColors: ThemeColors = {
  ground: '#151210',
  panel: '#1e1a17',
  edge: '#2f2925',
  edgeStrong: '#3d3530',
  ink: '#f3eee7',
  inkDim: '#e2dbd2',
  inkMuted: '#a89f95',
  inkFaint: '#968d83',
  signal: '#f0643f',
  signalInk: '#1a0d08',
  signalText: '#f47a58',
  signalSoft: '#3a211a',
  danger: '#ff7a98',
  dangerSoft: '#3d1a24',
  ok: '#4cc38a',
  okSoft: '#15302a',
  info: '#8bb8e8',
  infoSoft: '#1b2733',
  wait: '#e0b24f',
  waitSoft: '#2f2715',
  speakerTints: [
    { bg: '#2b2724', fg: '#c9c1b7' },
    { bg: '#163331', fg: '#86d3cb' },
    { bg: '#2a2340', fg: '#c5b1f2' },
    { bg: '#272c15', fg: '#c3d083' },
    { bg: '#33281c', fg: '#dcbd93' },
    { bg: '#212833', fg: '#b3c0d3' },
    { bg: '#36202f', fg: '#eaa7d2' },
  ],
};

// iOS exposes the bundled fonts by PostScript name, not by asset filename.
export const fonts =
  Platform.OS === 'ios'
    ? {
        regular: 'NotoSans-Regular',
        medium: 'NotoSans-Medium',
        semibold: 'NotoSans-SemiBold',
        bold: 'NotoSans-Bold',
      }
    : {
        regular: 'NotoSans_400Regular',
        medium: 'NotoSans_500Medium',
        semibold: 'NotoSans_600SemiBold',
        bold: 'NotoSans_700Bold',
      };

// Menlo on iOS, the system monospace elsewhere.
export const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });

export type TypeStyle = { fontSize: number; lineHeight: number; fontFamily: string };

// The type scale (design/scr-1133-phone-density/png/scale-light.png). Unnamed weights are regular; another weight is
// `[type.body, { fontFamily: fonts.bold }]`.
export const type = {
  caption: { fontSize: 11, lineHeight: 14, fontFamily: fonts.semibold },
  meta: { fontSize: 12, lineHeight: 16, fontFamily: fonts.regular },
  small: { fontSize: 13, lineHeight: 18, fontFamily: fonts.regular },
  body: { fontSize: 15, lineHeight: 20, fontFamily: fonts.regular },
  transcript: { fontSize: 16, lineHeight: 22, fontFamily: fonts.regular },
  // A passage read aloud with the phone at arm's length (P14b).
  reading: { fontSize: 18, lineHeight: 28, fontFamily: fonts.regular },
  title: { fontSize: 18, lineHeight: 24, fontFamily: fonts.bold },
  screen: { fontSize: 22, lineHeight: 28, fontFamily: fonts.bold },
  display: { fontSize: 44, lineHeight: 52, fontFamily: mono },
} as const satisfies Record<string, TypeStyle>;

// Tabular digits: every digit is as wide as the next, so a changing number keeps its width. Spread into a Text style;
// nothing else writes `fontVariant`.
export const numeric = { fontVariant: ['tabular-nums'] } as const;

export const space = { xs: 4, s: 8, m: 12, l: 16, xl: 24, xxl: 32, edge: 16, inset: 12 } as const;

export const radius = { card: 12, sheet: 20, pill: 999, control: 10 } as const;

// Element heights in dp.
export const size = {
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
} as const;

// Spread onto chrome Text (headers, pills, buttons, tab labels, chips). Body and transcript text scale fully.
export const chromeText = { maxFontSizeMultiplier: 1.2 } as const;
