import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import type { HapticKind } from './haptics';
import { Icon, type IconName } from './TabIcon';
import { Tappable } from './Tappable';
import { chromeText, radius, size, type } from './tokens';
import { useTheme } from './useTheme';
import { fonts } from './tokens';

export type ButtonProps = {
  label: string;
  busyLabel?: string;
  onPress: () => void;
  variant: 'primary' | 'secondary' | 'quiet' | 'danger';
  size?: 'regular' | 'small';
  busy?: boolean;
  disabled?: boolean;
  icon?: IconName;
  haptic?: HapticKind;
  testID?: string;
};

const spinnerSize = 16;
const spinnerGap = 8;

// 44 (36 small) high. Busy swaps the label for `busyLabel` and shows a spinner; both labels are always laid out, one
// hidden, so the button keeps one width and nothing around it jumps.
export function Button({
  label,
  busyLabel,
  onPress,
  variant,
  size: buttonSize = 'regular',
  busy = false,
  disabled,
  icon,
  haptic,
  testID,
}: ButtonProps) {
  const { colors } = useTheme();
  const palette = {
    primary: { bg: colors.signal, fg: colors.signalInk, border: colors.signal },
    secondary: { bg: colors.panel, fg: colors.ink, border: colors.edgeStrong },
    quiet: { bg: 'transparent', fg: colors.signalText, border: 'transparent' },
    danger: { bg: colors.danger, fg: colors.panel, border: colors.danger },
  }[variant];
  const showBusyLabel = busy && busyLabel !== undefined;
  const text = {
    ...type.body,
    fontFamily: fonts.semibold,
    color: palette.fg,
    textAlign: 'center' as const,
  };
  const hidden = { height: 0, opacity: 0, overflow: 'hidden' as const };

  return (
    <Tappable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={showBusyLabel ? busyLabel : label}
      onPress={onPress}
      busy={busy}
      disabled={disabled}
      haptic={haptic}
      style={[
        styles.base,
        {
          height: buttonSize === 'small' ? size.buttonSmall : size.button,
          backgroundColor: palette.bg,
          borderColor: palette.border,
        },
      ]}
    >
      <View
        style={[
          styles.content,
          busy && { transform: [{ translateX: (spinnerSize + spinnerGap) / 2 }] },
        ]}
      >
        {busy ? (
          <ActivityIndicator
            size="small"
            color={palette.fg}
            style={styles.spinner}
            testID={testID ? `${testID}-spinner` : undefined}
          />
        ) : icon ? (
          <Icon name={icon} color={palette.fg} size={18} />
        ) : null}
        <View style={styles.labels}>
          <Text
            {...chromeText}
            numberOfLines={1}
            style={[text, showBusyLabel && hidden]}
            accessibilityElementsHidden={showBusyLabel}
            importantForAccessibility={showBusyLabel ? 'no-hide-descendants' : 'auto'}
          >
            {label}
          </Text>
          {busyLabel !== undefined ? (
            <Text
              {...chromeText}
              numberOfLines={1}
              style={[text, !showBusyLabel && hidden]}
              accessibilityElementsHidden={!showBusyLabel}
              importantForAccessibility={showBusyLabel ? 'auto' : 'no-hide-descendants'}
            >
              {busyLabel}
            </Text>
          ) : null}
        </View>
      </View>
    </Tappable>
  );
}

const styles = StyleSheet.create({
  base: {
    borderRadius: radius.control,
    borderWidth: StyleSheet.hairlineWidth * 2,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  content: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  labels: { alignItems: 'center' },
  // Sits in the padding to the left of the label, so the label never moves.
  spinner: { position: 'absolute', left: -(spinnerSize + spinnerGap) },
});
