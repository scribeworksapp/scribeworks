import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';

// TODO: replace this placeholder with the recording page with transcript and player.
export function RecordingScreen() {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.root, { backgroundColor: colors.ground }]}
      testID={screenTestIds.recording}
    >
      <Text style={{ color: colors.inkMuted }}>P4 recording</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
});
