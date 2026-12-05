import { useRouter } from 'expo-router';
import { useShareIntent } from 'expo-share-intent';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { defaultTitle } from '../../core/recordings/defaultTitle';
import type { CapturedAudio } from '../../core/sources/types';
import { useServices } from '../../services/ServicesProvider';
import { UnreadableAudioError } from '../../sources/file/fileSource';
import { addCapturedFile, firstSharedFile } from '../../sources/file/shareIntake';
import { useFileSource } from '../../sources/file/useFileSource';
import { useTheme } from '../../theme';
import { durationLabel } from '../home/recordingRows';
import { screenTestIds } from '../screenTestIds';

type State =
  | { kind: 'empty' }
  | { kind: 'preparing' }
  | { kind: 'ready'; audio: CapturedAudio }
  | { kind: 'error'; message: string };

// P9: a file another app shared. Name it and add it; the same file twice opens the existing recording (S6).
export function SharedScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { repo, pipeline } = useServices();
  const files = useFileSource();
  const { shareIntent, resetShareIntent } = useShareIntent();
  const [state, setState] = useState<State>({ kind: 'empty' });
  const [title, setTitle] = useState('');
  const shared = firstSharedFile(shareIntent);
  const sharedUri = shared?.uri;

  useEffect(() => {
    if (!shared) return;
    let live = true;
    setState({ kind: 'preparing' });
    files.fromFile(shared).then(
      (audio) => {
        if (!live) return void files.discard(audio);
        setTitle(defaultTitle(audio.sourceName, audio.recordedAt));
        setState({ kind: 'ready', audio });
      },
      (e: unknown) => {
        if (!live) return;
        setState({
          kind: 'error',
          message:
            e instanceof UnreadableAudioError
              ? e.message
              : 'That file could not be read. Try sharing it again.',
        });
      },
    );
    return () => {
      live = false;
    };
    // The copy is made once per shared file.
  }, [sharedUri, files]);

  async function add(audio: CapturedAudio) {
    const { recording, created } = await addCapturedFile(
      repo,
      files,
      audio,
      title.trim() || defaultTitle(audio.sourceName, audio.recordedAt),
    );
    resetShareIntent();
    if (created) {
      pipeline.kick();
      router.replace('/');
    } else {
      router.replace({
        pathname: '/recording/[id]',
        params: { id: recording.id, notice: 'already-added' },
      });
    }
  }

  async function cancel() {
    if (state.kind === 'ready') await files.discard(state.audio);
    resetShareIntent();
    router.replace('/');
  }

  return (
    <View style={[styles.root, { backgroundColor: colors.ground }]} testID={screenTestIds.shared}>
      <Text style={[styles.heading, { color: colors.ink }]}>Add to ScribeWorks</Text>
      {state.kind === 'empty' && (
        <Text style={{ color: colors.inkMuted }}>
          Nothing shared. Share an audio file to ScribeWorks from another app.
        </Text>
      )}
      {state.kind === 'preparing' && (
        <Text style={{ color: colors.inkMuted }}>Reading the file</Text>
      )}
      {state.kind === 'error' && (
        <Text testID="shared-error" style={{ color: colors.danger }}>
          {state.message}
        </Text>
      )}
      {state.kind === 'ready' && (
        <>
          <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
            <Text style={{ color: colors.ink, fontWeight: '700' }}>{state.audio.sourceName}</Text>
            <Text testID="shared-length" style={{ color: colors.inkMuted }}>
              {durationLabel(state.audio.durationMs)}
            </Text>
          </View>
          <Text style={{ color: colors.inkMuted, fontWeight: '700' }}>Title</Text>
          <TextInput
            testID="shared-title"
            value={title}
            onChangeText={setTitle}
            style={[styles.input, { color: colors.ink, borderColor: colors.edgeStrong }]}
          />
          <Pressable
            accessibilityRole="button"
            onPress={() => void add(state.audio)}
            style={[styles.primary, { backgroundColor: colors.signal }]}
          >
            <Text style={{ color: colors.signalInk, fontWeight: '700' }}>Add and transcribe</Text>
          </Pressable>
        </>
      )}
      <Pressable accessibilityRole="button" onPress={() => void cancel()} style={styles.secondary}>
        <Text style={{ color: colors.inkMuted, fontWeight: '700' }}>Cancel</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 20, gap: 12 },
  heading: { fontSize: 22, fontWeight: '800' },
  card: { borderWidth: 1, borderRadius: 14, padding: 14, gap: 4 },
  input: { borderWidth: 1, borderRadius: 14, padding: 14, fontSize: 16 },
  primary: { borderRadius: 14, padding: 16, alignItems: 'center' },
  secondary: { padding: 12, alignItems: 'center' },
});
