import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '../../theme';
import { settingsSectionTestIds } from '../screenTestIds';

// TODO: replace this placeholder with the upload and keep-audio settings.
export function UploadSection() {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
      testID={settingsSectionTestIds.upload}
    >
      <Text style={{ color: colors.inkMuted }}>Upload</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { padding: 16, borderWidth: 1, borderRadius: 12 },
});
