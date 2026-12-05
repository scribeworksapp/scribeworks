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
};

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
};

// Noto Sans, loaded at startup by app/_layout.tsx (@expo-google-fonts/noto-sans). A family name is one weight, so a
// style sets `fontFamily: fonts.bold` and never `fontWeight`.
export const fonts = {
  regular: 'NotoSans_400Regular',
  medium: 'NotoSans_500Medium',
  semibold: 'NotoSans_600SemiBold',
  bold: 'NotoSans_700Bold',
} as const;
