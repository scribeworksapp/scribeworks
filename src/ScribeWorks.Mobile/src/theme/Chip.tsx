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
  disabled?: boolean;
  testID?: string;
  testOnly_pressed?: boolean;
};

// A 32 high pill for filters and picks. Tapping it plays the selection haptic.
export function Chip({
  label,
  selected = false,
  onPress,
  tint,
  leading,
  disabled,
  testID,
  testOnly_pressed,
}: ChipProps) {
  const { colors } = useTheme();
  // As the mock-up's .chip and .chip.on: unselected is muted text on the panel, selected is the inverted ink pill.
  const bg = tint?.bg ?? (selected ? colors.ink : colors.panel);
  const fg = tint?.fg ?? (selected ? colors.ground : colors.inkMuted);
  const border = selected ? colors.ink : colors.edgeStrong;
  return (
    <Tappable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      haptic="selection"
      disabled={disabled}
      testOnly_pressed={testOnly_pressed}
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
