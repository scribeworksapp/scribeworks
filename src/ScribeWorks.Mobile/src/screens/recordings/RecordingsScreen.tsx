import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';

// TODO: replace this placeholder with the recordings list with source chips.
export function RecordingsScreen() {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.root, { backgroundColor: colors.ground }]}
      testID={screenTestIds.recordings}
    >
      <Text style={{ color: colors.inkMuted }}>P2 recordings home</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
});
