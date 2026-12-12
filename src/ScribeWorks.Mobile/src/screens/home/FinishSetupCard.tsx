import { useRouter } from 'expo-router';
import { useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { cardItems } from '../../core/setup/cardItems';
import type { CardItem } from '../../core/setup/types';
import { useSetupFacts } from '../../setup/useSetupFacts';
import { useServices } from '../../services/ServicesProvider';
import {
  chromeText,
  IconButton,
  type IconName,
  ListRow,
  radius,
  space,
  type,
  useTheme,
} from '../../theme';
import { runDownload, TextAction } from '../settings/sections/modelControls';

// Each card item as P7 draws it: a title, one short line and an icon.
const itemText: Record<CardItem['step'], { title: string; line: string; icon: IconName }> = {
  'model-retry': {
    title: 'Speech model',
    line: 'The download failed. Transcripts wait for it.',
    icon: 'refresh',
  },
  languages: {
    title: 'Languages',
    line: 'The ones you speak in recordings',
    icon: 'language',
  },
  'speech-model': {
    title: 'Speech model',
    line: 'Pick one that fits your languages',
    icon: 'import',
  },
  permissions: {
    title: 'Permissions',
    line: 'Microphone access',
    icon: 'mic',
  },
  upload: { title: 'Upload and privacy', line: 'Choose when recordings upload', icon: 'upload' },
  'ai-provider': { title: 'AI provider', line: 'Connect a provider on your server', icon: 'agent' },
  'who-can-join': { title: 'Who can join', line: 'Choose who may sign up', icon: 'users' },
  cleanup: { title: 'Clean-up', line: 'Tidy transcripts after upload', icon: 'sparkles' },
  speakers: {
    title: 'Speakers and your voice',
    line: 'So your name goes on your lines',
    icon: 'users',
  },
  vocabulary: { title: 'Vocabulary', line: 'Names and terms you use', icon: 'bookmark' },
  'quick-start': { title: 'Quick start', line: 'Record from the lock screen', icon: 'lock' },
  welcome: { title: 'Welcome', line: '', icon: 'info' },
  done: { title: 'Done', line: '', icon: 'check' },
  'when-it-runs': { title: 'When it runs', line: '', icon: 'info' },
};

// The model-retry row for a model that was never downloaded (no Wi-Fi, or "Download now" was off).
const notDownloadedLine = 'Not downloaded yet. Transcripts wait for it.';

// The "Finish setting up" card at the top of Recordings (P7, D9): what the wizard left undone, until it is dismissed.
export function FinishSetupCard() {
  const { colors } = useTheme();
  const router = useRouter();
  const [retryError, setRetryError] = useState<string | null>(null);
  const { setup, models, speakerModels } = useServices();
  const state = useSyncExternalStore(setup.subscribe, setup.get);
  const facts = useSetupFacts();
  const items = cardItems(state, facts);
  const failed = facts.modelFailed;
  if (state.cardDismissed || items.length === 0) return null;

  // The speaker models come with the transcription model, as in Settings.
  const retry = () => {
    const fail = setRetryError;
    runDownload(models, models.selectedId(), fail);
    const speaker = speakerModels.catalog()[0];
    const status = speakerModels.state(speaker.id).status;
    if (status === 'missing' || status === 'failed') runDownload(speakerModels, speaker.id, fail);
  };

  return (
    <View
      testID="finish-setup-card"
      style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}
    >
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text
            {...chromeText}
            accessibilityRole="header"
            style={[type.title, { color: colors.ink }]}
          >
            Finish setting up
          </Text>
          <Text style={[type.small, { color: colors.inkMuted }]}>
            Optional · about 2 minutes each
          </Text>
        </View>
        <IconButton
          icon="close"
          accessibilityLabel="Dismiss"
          onPress={() => void setup.dismissCard()}
        />
      </View>
      {items.map((item) => {
        const text = itemText[item.step];
        if (item.step === 'model-retry') {
          return (
            <View key={item.step} style={[styles.divided, { borderTopColor: colors.edge }]}>
              <ListRow
                testID="finish-setup-item-model-retry"
                icon={text.icon}
                title={text.title}
                detail={retryError ?? (failed ? text.line : notDownloadedLine)}
                right={
                  <TextAction
                    label={failed ? 'Retry' : 'Download'}
                    text={failed ? 'Retry' : 'Download'}
                    tone="signal"
                    onPress={retry}
                  />
                }
              />
            </View>
          );
        }
        return (
          <View key={item.step} style={[styles.divided, { borderTopColor: colors.edge }]}>
            <ListRow
              testID={`finish-setup-item-${item.step}`}
              icon={text.icon}
              title={text.title}
              detail={text.line}
              value={item.recommended ? 'Recommended' : undefined}
              chevron
              onPress={() => router.push(`/setup?step=${item.step}&mode=single`)}
            />
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderWidth: 1,
    borderRadius: radius.card,
    marginHorizontal: space.edge,
    overflow: 'hidden',
  },
  header: { flexDirection: 'row', alignItems: 'center', padding: space.m, paddingBottom: space.s },
  divided: { borderTopWidth: StyleSheet.hairlineWidth },
  headerText: { flex: 1 },
});
