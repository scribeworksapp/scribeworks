/* eslint-disable scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { StyleSheet, Text, type TextStyle, View } from 'react-native';
import { chromeText, fonts, Icon, useTheme } from '../../theme';

// The small muted "Lock screen" chip on a recording that was started from the lock screen (list row and details).
// leadingDot puts the " · " separator inside the unit, so a wrap never strands it at the end of the line before.
export function LockScreenTag({
  leadingDot = false,
  textStyle,
}: {
  leadingDot?: boolean;
  // Replaces the default 15 / 18 text, for a line set in another size (the recording page's meta line).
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
  tag: { flexDirection: 'row', alignItems: 'center', gap: 3, flexWrap: 'nowrap', flexShrink: 0 },
  text: { fontSize: 15, lineHeight: 18, fontFamily: fonts.regular },
});
