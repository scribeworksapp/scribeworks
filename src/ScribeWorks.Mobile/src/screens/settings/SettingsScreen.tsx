import { ScrollView, StyleSheet } from 'react-native';
import { ScreenHeading, SectionHeader, space, useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import { AiServerSection } from './AiServerSection';
import { AccountSection } from './AccountSection';
import { CleanupSection } from './CleanupSection';
import { AgentsSection } from './AgentsSection';
import { IntegrationsSection } from './IntegrationsSection';
import { LockedSyncSection } from './LockedSyncSection';
import { RecordingSection } from './RecordingSection';
import { TranscriptionSection } from './TranscriptionSection';
import { UploadSection } from './UploadSection';

// P6: the settings page is its sections, each under a small-caps header. The order is today's (SCR-1133 D10).
export function SettingsScreen() {
  const { colors } = useTheme();
  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      testID={screenTestIds.settings}
    >
      <ScreenHeading title="Settings" />
      <SectionHeader label="Server" />
      <AccountSection />
      <AgentsSection />
      <SectionHeader label="Transcription" />
      <TranscriptionSection />
      <CleanupSection />
      <AiServerSection />
      <SectionHeader label="Upload" />
      <UploadSection />
      <RecordingSection />
      <LockedSyncSection />
      <SectionHeader label="Integrations" />
      <IntegrationsSection />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.edge, paddingBottom: space.xl },
});
