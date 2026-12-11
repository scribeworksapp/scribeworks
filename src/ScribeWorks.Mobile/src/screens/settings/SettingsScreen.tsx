/* eslint-disable scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { fonts, useTheme } from '../../theme';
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

function Header({ children }: { children: string }) {
  const { colors } = useTheme();
  return <Text style={[styles.header, { color: colors.inkMuted }]}>{children}</Text>;
}

// P6: the settings page is its sections, each under a small-caps header.
export function SettingsScreen() {
  const { colors } = useTheme();
  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      testID={screenTestIds.settings}
    >
      <Text accessibilityRole="header" style={[styles.title, { color: colors.ink }]}>
        Settings
      </Text>
      <View style={styles.group}>
        <Header>SERVER</Header>
        <AccountSection />
      </View>
      <AgentsSection />
      <View style={styles.group}>
        <Header>TRANSCRIPTION</Header>
        <TranscriptionSection />
      </View>
      <CleanupSection />
      <AiServerSection />
      <View style={styles.group}>
        <Header>UPLOAD</Header>
        <UploadSection />
      </View>
      <RecordingSection />
      <LockedSyncSection />
      <View style={styles.group}>
        <Header>INTEGRATIONS</Header>
        <IntegrationsSection />
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 16, gap: 20 },
  title: { fontFamily: fonts.bold, fontSize: 32 },
  group: { gap: 8 },
  header: { fontFamily: fonts.bold, fontSize: 14, letterSpacing: 1, paddingHorizontal: 4 },
});
