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

// Noto Sans, loaded at startup by app/_layout.tsx (@expo-google-fonts/noto-sans). A family name is one weight, so a
// style sets `fontFamily: fonts.bold` and never `fontWeight`.
export const fonts = {
  regular: 'NotoSans_400Regular',
  medium: 'NotoSans_500Medium',
  semibold: 'NotoSans_600SemiBold',
  bold: 'NotoSans_700Bold',
} as const;
