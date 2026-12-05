import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';

// TODO: replace this placeholder with the Plaud pairing flow.
export function PlaudConnectScreen() {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.root, { backgroundColor: colors.ground }]}
      testID={screenTestIds.plaudConnect}
    >
      <Text style={{ color: colors.inkMuted }}>P7 Plaud connect</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
});
