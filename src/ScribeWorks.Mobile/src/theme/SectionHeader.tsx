import { StyleSheet, Text } from 'react-native';
import { chromeText, space, type } from './tokens';
import { useTheme } from './useTheme';

// The small caps label above a group of rows (SERVER, TRANSCRIPTION).
export function SectionHeader({ label }: { label: string }) {
  const { colors } = useTheme();
  return (
    <Text
      {...chromeText}
      accessibilityRole="header"
      style={[type.caption, styles.header, { color: colors.inkMuted }]}
    >
      {label.toUpperCase()}
    </Text>
  );
}

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: space.edge + space.xs,
    paddingTop: space.l,
    paddingBottom: space.xs,
    letterSpacing: 0.5,
  },
});
