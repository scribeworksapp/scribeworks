import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import type { ComponentProps } from 'react';
import type { ColorValue } from 'react-native';

// The icon set of the v1 mock-ups, drawn from @expo/vector-icons (MaterialCommunityIcons). A screen names the glyph by
// its role here, never by a vendor glyph name, so one place decides what each role looks like.
const glyphs = {
  recordings: 'format-list-bulleted',
  sources: 'power-plug-outline',
  settings: 'cog-outline',
  back: 'chevron-left',
  forward: 'chevron-right',
  more: 'dots-horizontal',
  search: 'magnify',
  close: 'close',
  mic: 'microphone-outline',
  record: 'record-circle-outline',
  pause: 'pause',
  play: 'play',
  stop: 'stop',
  title: 'format-title',
  import: 'tray-arrow-down',
  file: 'file-music-outline',
  share: 'export-variant',
  device: 'bluetooth',
  phone: 'cellphone',
  check: 'check',
  warning: 'alert-outline',
  delete: 'trash-can-outline',
  speed: 'speedometer',
  folder: 'folder-outline',
  cloud: 'cloud-outline',
  webhook: 'webhook',
  agent: 'robot-outline',
  external: 'open-in-new',
  bookmark: 'bookmark-outline',
  bell: 'bell-outline',
  lock: 'lock-outline',
  copy: 'content-copy',
  edit: 'pencil-outline',
  refresh: 'refresh',
  phoneButton: 'cellphone-key',
  expand: 'chevron-down',
  info: 'information-outline',
  users: 'account-multiple-outline',
  globe: 'web',
  sparkles: 'creation-outline',
  upload: 'tray-arrow-up',
  grip: 'drag-vertical',
  plus: 'plus',
  language: 'translate',
  waveform: 'waveform',
} as const satisfies Record<string, ComponentProps<typeof MaterialCommunityIcons>['name']>;

export type IconName = keyof typeof glyphs;

export type IconProps = { name: IconName; color: ColorValue; size?: number };

// Icon (the colour is a plain colour string): `<Icon name="recordings" color={colors.ink} size={24} />`. Also the tab bar's icon (see app/(tabs)/_layout.tsx).
export function Icon({ name, color, size = 24 }: IconProps) {
  return (
    <MaterialCommunityIcons
      name={glyphs[name]}
      color={typeof color === 'string' ? color : undefined}
      size={size}
      accessibilityElementsHidden
      importantForAccessibility="no"
    />
  );
}
