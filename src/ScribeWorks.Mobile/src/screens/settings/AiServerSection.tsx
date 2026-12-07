import { StyleSheet, Text, View } from 'react-native';
import { fonts, useTheme } from '../../theme';

// P10: the "AI on your server" group of Settings, read-only.
// TODO: replace with the real group (the server's models, Local or Cloud, from ai.getAiSettings).
export function AiServerSection() {
  const { colors } = useTheme();
  return (
    <View style={styles.group} testID="ai-server-section">
      <Text style={[styles.header, { color: colors.inkMuted }]}>AI ON YOUR SERVER</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  header: { fontFamily: fonts.bold, fontSize: 14, letterSpacing: 1, paddingHorizontal: 4 },
});
