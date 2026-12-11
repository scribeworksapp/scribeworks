/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useRouter } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { useEffect, useState } from 'react';
import {
  Image,
  type ImageSourcePropType,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import appIcon from '../../../assets/app-icon-1024.png';
import { getShareReferrer } from '../../../modules/share-referrer';
import { defaultTitle } from '../../core/recordings/defaultTitle';
import type { CapturedAudio } from '../../core/sources/types';
import { useServices } from '../../services/ServicesProvider';
import { UnreadableAudioError } from '../../sources/file/fileSource';
import { addCapturedFile, firstSharedFile } from '../../sources/file/shareIntake';
import { useFileSource } from '../../sources/file/useFileSource';
import { fonts, useTheme } from '../../theme';
import { durationLabel } from '../home/recordingRows';
import { screenTestIds } from '../screenTestIds';

type State =
  | { kind: 'empty' }
  | { kind: 'preparing' }
  | { kind: 'ready'; audio: CapturedAudio }
  | { kind: 'error'; message: string };

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const isoParts = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/;

// "2 Dec 2026, 17:12" in the recording's own offset, read from the ISO string without Date.
function recordedLabel(recordedAt: string): string {
  const match = isoParts.exec(recordedAt);
  if (!match) throw new Error(`recordedAt is not an ISO 8601 date-time: ${recordedAt}`);
  const [, year, month, day, hour, minute] = match;
  return `${Number(day)} ${months[Number(month) - 1]} ${year}, ${hour}:${minute}`;
}

// P9: a file another app shared. Name it and add it; the same file twice opens the existing recording (S6).
export function SharedScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { repo, pipeline } = useServices();
  const files = useFileSource();
  const { shareIntent, resetShareIntent } = useShareIntentContext();
  const [state, setState] = useState<State>({ kind: 'empty' });
  const [title, setTitle] = useState('');
  const [sharedFrom, setSharedFrom] = useState<string | null>(null);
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

  // The sharing app, read when each share arrives: the activity is re-used, so a later share can come from another app.
  useEffect(() => {
    let live = true;
    setSharedFrom(null);
    if (sharedUri) {
      void getShareReferrer().then((referrer) => {
        if (live) setSharedFrom(referrer?.appLabel ?? null);
      });
    }
    return () => {
      live = false;
    };
  }, [sharedUri]);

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
      router.push({ pathname: '/recording/[id]', params: { id: recording.id } });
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
      <View style={styles.header}>
        {/* Metro resolves the png import to an asset id, the design-parity Vite build to a URL: both are valid sources,
            but vite/client types the import as string. */}
        <Image
          source={appIcon as unknown as ImageSourcePropType}
          style={styles.logo}
          accessibilityIgnoresInvertColors
        />
        <Text style={[styles.heading, { color: colors.ink }]}>Add to ScribeWorks</Text>
      </View>
      {state.kind === 'empty' && (
        <Text style={[styles.body, { color: colors.inkMuted }]}>
          Nothing shared. Share an audio file to ScribeWorks from another app.
        </Text>
      )}
      {state.kind === 'preparing' && (
        <Text style={[styles.body, { color: colors.inkMuted }]}>Reading the file</Text>
      )}
      {state.kind === 'error' && (
        <Text testID="shared-error" style={[styles.body, { color: colors.danger }]}>
          {state.message}
        </Text>
      )}
      {state.kind === 'ready' && (
        <>
          <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
            <View style={styles.cardTop}>
              <Text
                testID="shared-file-name"
                numberOfLines={1}
                style={[styles.fileName, { color: colors.ink }]}
              >
                {shared?.name ?? state.audio.sourceName}
              </Text>
              <Text testID="shared-length" style={[styles.length, { color: colors.ink }]}>
                {durationLabel(state.audio.durationMs)}
              </Text>
            </View>
            <Text style={[styles.meta, { color: colors.inkMuted }]}>
              {sharedFrom ? `from ${sharedFrom} · ` : ''}
              {recordedLabel(state.audio.recordedAt)}
            </Text>
          </View>
          <Text style={[styles.label, { color: colors.inkMuted }]}>Title</Text>
          <TextInput
            testID="shared-title"
            value={title}
            onChangeText={setTitle}
            style={[
              styles.input,
              { color: colors.ink, borderColor: colors.edgeStrong, backgroundColor: colors.panel },
            ]}
          />
          <Text style={[styles.label, { color: colors.inkMuted }]}>Recorded</Text>
          <View
            style={[
              styles.input,
              styles.recorded,
              { borderColor: colors.edge, backgroundColor: colors.panel },
            ]}
          >
            <Text testID="shared-recorded" style={[styles.inputText, { color: colors.ink }]}>
              {recordedLabel(state.audio.recordedAt)}
            </Text>
            <Text style={[styles.meta, { color: colors.inkMuted }]}>from the file</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => void add(state.audio)}
            style={[styles.primary, { backgroundColor: colors.signal }]}
          >
            <Text style={[styles.primaryText, { color: colors.signalInk }]}>
              Add and transcribe
            </Text>
          </Pressable>
        </>
      )}
      <Pressable accessibilityRole="button" onPress={() => void cancel()} style={styles.secondary}>
        <Text style={[styles.cancel, { color: colors.inkMuted }]}>Cancel</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: 20, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { width: 34, height: 34, borderRadius: 8 },
  heading: { fontSize: 22, fontFamily: fonts.bold },
  body: { fontSize: 16, fontFamily: fonts.regular },
  card: { borderWidth: 1, borderRadius: 16, padding: 16, gap: 4 },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  fileName: { flex: 1, fontSize: 17, fontFamily: fonts.bold },
  length: { fontSize: 17, fontFamily: fonts.regular },
  meta: { fontSize: 15, fontFamily: fonts.regular },
  label: { fontSize: 16, fontFamily: fonts.bold },
  input: { borderWidth: 1, borderRadius: 16, padding: 16, fontSize: 18, fontFamily: fonts.regular },
  inputText: { fontSize: 18, fontFamily: fonts.regular },
  recorded: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  primary: { borderRadius: 16, padding: 18, alignItems: 'center' },
  primaryText: { fontSize: 20, fontFamily: fonts.regular },
  secondary: { padding: 12, alignItems: 'center' },
  cancel: { fontSize: 16, fontFamily: fonts.bold },
});
