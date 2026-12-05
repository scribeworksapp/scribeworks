import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';

// TODO: replace this placeholder with the Plaud device page.
export function PlaudDeviceScreen() {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.root, { backgroundColor: colors.ground }]}
      testID={screenTestIds.plaudDevice}
    >
      <Text style={{ color: colors.inkMuted }}>P8 Plaud device</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 24 },
});
