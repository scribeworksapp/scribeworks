import { StyleSheet, Text, type TextStyle, View } from 'react-native';
import { chromeText, Icon, type, useTheme } from '../../theme';

// The small muted "Lock screen" chip on a recording that was started from the lock screen (list row and details).
// leadingDot puts the " · " separator inside the unit, so a wrap never strands it at the end of the line before.
export function LockScreenTag({
  leadingDot = false,
  textStyle,
}: {
  leadingDot?: boolean;
  // Replaces the default type.small text, for a line set in another size (the recording page's meta line).
  textStyle?: TextStyle;
}) {
  const { colors } = useTheme();
  return (
    <View style={styles.tag} testID="lock-screen-tag">
      {leadingDot && (
        <Text {...chromeText} style={[styles.text, textStyle, { color: colors.inkMuted }]}>
          ·
        </Text>
      )}
      <Icon name="lock" color={colors.inkMuted} size={14} />
      <Text
        {...chromeText}
        style={[styles.text, textStyle, { color: colors.inkMuted }]}
        numberOfLines={1}
      >
        Lock screen
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3 /* P2: icon to label */,
    flexWrap: 'nowrap',
    flexShrink: 0,
  },
  text: { ...type.small },
});
