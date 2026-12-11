import { StyleSheet } from 'react-native';
import type { HapticKind } from './haptics';
import { Icon, type IconName } from './TabIcon';
import { Tappable } from './Tappable';
import { radius, space } from './tokens';
import { useTheme } from './useTheme';

export type IconButtonProps = {
  icon: IconName;
  accessibilityLabel: string;
  onPress: () => void;
  haptic?: HapticKind;
  size?: number;
  disabled?: boolean;
  testID?: string;
  testOnly_pressed?: boolean;
};

// A glyph with padding around it; hitSlop (from Tappable's `icon` shape) brings the hit area up to 44 x 44.
export function IconButton({
  icon,
  accessibilityLabel,
  onPress,
  haptic,
  size = 24,
  disabled,
  testID,
  testOnly_pressed,
}: IconButtonProps) {
  const { colors } = useTheme();
  const box = size + space.s * 2;
  return (
    <Tappable
      shape="icon"
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      haptic={haptic}
      disabled={disabled}
      testOnly_pressed={testOnly_pressed}
      style={[styles.base, { width: box, height: box }]}
    >
      <Icon name={icon} color={colors.ink} size={size} />
    </Tappable>
  );
}

const styles = StyleSheet.create({
  base: { alignItems: 'center', justifyContent: 'center', borderRadius: radius.pill },
});
