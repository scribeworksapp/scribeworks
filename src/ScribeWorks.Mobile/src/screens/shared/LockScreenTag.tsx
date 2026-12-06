import { StyleSheet, Text, View } from 'react-native';
import { fonts, Icon, useTheme } from '../../theme';

// The small muted "Lock screen" chip on a recording that was started from the lock screen (list row and details).
export function LockScreenTag() {
  const { colors } = useTheme();
  return (
    <View style={styles.tag} testID="lock-screen-tag">
      <Icon name="lock" color={colors.inkMuted} size={14} />
      <Text style={[styles.text, { color: colors.inkMuted }]} numberOfLines={1}>
        Lock screen
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  tag: { flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 0 },
  text: { fontSize: 15, lineHeight: 18, fontFamily: fonts.regular },
});
