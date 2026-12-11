import type { ReactNode } from 'react';
import { StyleSheet, Text } from 'react-native';
import { Tappable } from './Tappable';
import { chromeText, fonts, radius, size, space, type, type SpeakerTint } from './tokens';
import { useTheme } from './useTheme';

export type ChipProps = {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  tint?: SpeakerTint;
  leading?: ReactNode;
  testID?: string;
};

// A 32 high pill for filters and picks. Tapping it plays the selection haptic.
export function Chip({ label, selected = false, onPress, tint, leading, testID }: ChipProps) {
  const { colors } = useTheme();
  const bg = tint?.bg ?? (selected ? colors.signalSoft : colors.panel);
  const fg = tint?.fg ?? (selected ? colors.signalText : colors.ink);
  const border = selected ? colors.signal : colors.edgeStrong;
  return (
    <Tappable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      haptic="selection"
      style={[styles.base, { backgroundColor: bg, borderColor: border }]}
    >
      {leading}
      <Text
        {...chromeText}
        numberOfLines={1}
        style={[type.small, { fontFamily: fonts.semibold, color: fg }]}
      >
        {label}
      </Text>
    </Tappable>
  );
}

const styles = StyleSheet.create({
  base: {
    height: size.chip,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth * 2,
    paddingHorizontal: space.m,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: space.xs,
  },
});
