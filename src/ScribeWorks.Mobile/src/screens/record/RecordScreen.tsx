import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';

// TODO: replace this placeholder with the phone-mic recorder.
export function RecordScreen() {
  const { colors } = useTheme();
  return (
    <View style={[styles.root, { backgroundColor: colors.ground }]} testID={screenTestIds.record}>
      <Text style={{ color: colors.inkMuted }}>P3 record</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
});
