import { ScrollView, StyleSheet } from 'react-native';
import { useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import { AccountSection } from './AccountSection';
import { TranscriptionSection } from './TranscriptionSection';
import { UploadSection } from './UploadSection';

// P6: the settings page is its three sections.
export function SettingsScreen() {
  const { colors } = useTheme();
  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      testID={screenTestIds.settings}
    >
      <AccountSection />
      <TranscriptionSection />
      <UploadSection />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 12 },
});
