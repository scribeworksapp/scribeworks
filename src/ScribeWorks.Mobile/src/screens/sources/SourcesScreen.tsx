import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { defaultTitle } from '../../core/recordings/defaultTitle';
import type { RecordingSource } from '../../core/sources/types';
import { useServices } from '../../services/ServicesProvider';
import { UnreadableAudioError } from '../../sources/file/fileSource';
import { addCapturedFile } from '../../sources/file/shareIntake';
import { useFileSource } from '../../sources/file/useFileSource';
import { useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';

// P5: every way to bring audio in (D6). The phone mic and Plaud open their screens; the file row opens the picker.
export function SourcesScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { sources, repo, pipeline } = useServices();
  const files = useFileSource();
  const [error, setError] = useState<string | null>(null);

  async function importFile() {
    setError(null);
    try {
      const audio = await files.pick();
      if (!audio) return;
      const title = defaultTitle(audio.sourceName, audio.recordedAt);
      const { recording, created } = await addCapturedFile(repo, files, audio, title);
      if (created) {
        pipeline.kick();
        router.push('/');
      } else {
        router.push({
          pathname: '/recording/[id]',
          params: { id: recording.id, notice: 'already-added' },
        });
      }
    } catch (e) {
      setError(
        e instanceof UnreadableAudioError ? e.message : 'That file could not be added. Try again.',
      );
    }
  }

  function open(source: RecordingSource) {
    if (source.kind === 'file') void importFile();
    else router.push(source.route as never);
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.ground }}
      contentContainerStyle={styles.content}
      testID={screenTestIds.sources}
    >
      <Text style={[styles.heading, { color: colors.ink }]}>Sources</Text>
      {error && (
        <Text testID="sources-error" style={{ color: colors.danger }}>
          {error}
        </Text>
      )}
      <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        {sources.list().map((source, index) => (
          <Pressable
            key={source.kind}
            testID={`source-${source.kind}`}
            accessibilityRole="button"
            onPress={() => open(source)}
            style={[styles.row, index > 0 && { borderTopWidth: 1, borderColor: colors.edge }]}
          >
            <Text style={[styles.title, { color: colors.ink }]}>{source.name}</Text>
            <Text style={{ color: colors.inkMuted }}>{source.description}</Text>
          </Pressable>
        ))}
        <View
          testID="source-later"
          style={[styles.row, { borderTopWidth: 1, borderColor: colors.edge }]}
        >
          <Text style={[styles.title, { color: colors.inkFaint }]}>More sources later</Text>
          <Text style={{ color: colors.inkFaint }}>
            Other recorders, a watched folder and cloud accounts
          </Text>
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: { padding: 20, gap: 14 },
  heading: { fontSize: 28, fontWeight: '800' },
  card: { borderWidth: 1, borderRadius: 16, overflow: 'hidden' },
  row: { padding: 16, gap: 4 },
  title: { fontSize: 17, fontWeight: '700' },
});
