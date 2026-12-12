import { ScrollView, StyleSheet, View } from 'react-native';
import { ScreenHeading, SectionHeader, space, useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';
import { section as account } from './sections/AccountSection';
import { section as agents } from './sections/AgentsSection';
import { section as aiServer } from './sections/AiServerSection';
import { section as cleanup } from './sections/CleanupSection';
import { section as languages } from './sections/LanguagesSection';
import { section as recordingStart } from './sections/RecordingStartSection';
import { section as speakers } from './sections/SpeakersSection';
import { section as speechModel } from './sections/SpeechModelSection';
import { section as uploadStorage } from './sections/UploadStorageSection';
import { section as vocabulary } from './sections/VocabularySection';
import { section as webhooks } from './sections/WebhooksSection';
import { section as whenItRuns } from './sections/WhenItRunsSection';

// TODO: replace this one long page with the group list and the group screens. Until then every section is drawn
// here under today's headers, in today's order.
export function SettingsScreen() {
  const { colors } = useTheme();
  const Account = account.Component;
  const Agents = agents.Component;
  const SpeechModel = speechModel.Component;
  const Languages = languages.Component;
  const Speakers = speakers.Component;
  const Vocabulary = vocabulary.Component;
  const Cleanup = cleanup.Component;
  const AiServer = aiServer.Component;
  const UploadStorage = uploadStorage.Component;
  const RecordingStart = recordingStart.Component;
  const WhenItRuns = whenItRuns.Component;
  const Webhooks = webhooks.Component;
  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      testID={screenTestIds.settings}
    >
      <ScreenHeading title="Settings" />
      <SectionHeader label="Server" />
      <Account />
      <SectionHeader label="Agents" />
      <Agents />
      <SectionHeader label="Transcription" />
      <View style={styles.cards}>
        <SpeechModel />
        <Languages />
        <Speakers />
        <Vocabulary />
      </View>
      <SectionHeader label="Clean-up · on your server" />
      <Cleanup />
      <SectionHeader label="AI on your server" />
      <AiServer />
      <SectionHeader label="Upload" />
      <UploadStorage />
      <SectionHeader label="Recording" />
      <RecordingStart />
      <SectionHeader label="While the phone is locked" />
      <WhenItRuns />
      <SectionHeader label="Integrations" />
      <Webhooks />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.edge, paddingBottom: space.xl },
  cards: { gap: space.m },
});
