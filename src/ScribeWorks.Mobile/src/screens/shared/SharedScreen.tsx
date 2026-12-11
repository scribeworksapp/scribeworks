import { Stack, useRouter } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { useEffect, useState } from 'react';
import { StyleSheet, Text, TextInput, View } from 'react-native';
import { getShareReferrer } from '../../../modules/share-referrer';
import { defaultTitle } from '../../core/recordings/defaultTitle';
import type { CapturedAudio } from '../../core/sources/types';
import { useServices } from '../../services/ServicesProvider';
import { UnreadableAudioError } from '../../sources/file/fileSource';
import { addCapturedFile, firstSharedFile } from '../../sources/file/shareIntake';
import { useFileSource } from '../../sources/file/useFileSource';
import {
  Button,
  chromeText,
  fonts,
  Icon,
  radius,
  size,
  space,
  Tappable,
  type,
  useTheme,
} from '../../theme';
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
  const [adding, setAdding] = useState(false);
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
    setAdding(true);
    let added: Awaited<ReturnType<typeof addCapturedFile>>;
    try {
      added = await addCapturedFile(
        repo,
        files,
        audio,
        title.trim() || defaultTitle(audio.sourceName, audio.recordedAt),
      );
    } catch (e) {
      setAdding(false);
      throw e;
    }
    const { recording, created } = added;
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
      <Stack.Screen options={{ title: 'Add to ScribeWorks' }} />
      {state.kind === 'empty' && (
        <Text style={[type.body, { color: colors.inkMuted }]}>
          Nothing shared. Share an audio file to ScribeWorks from another app.
        </Text>
      )}
      {state.kind === 'preparing' && (
        <Text style={[type.body, { color: colors.inkMuted }]}>Reading the file</Text>
      )}
      {state.kind === 'error' && (
        <Text testID="shared-error" style={[type.body, { color: colors.danger }]}>
          {state.message}
        </Text>
      )}
      {state.kind === 'ready' && (
        <>
          <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
            <View
              style={[styles.tile, { backgroundColor: colors.ground, borderColor: colors.edge }]}
            >
              <Icon name="file" color={colors.inkMuted} size={24} />
            </View>
            <View style={styles.cardText}>
              <Text
                testID="shared-file-name"
                numberOfLines={1}
                style={[type.body, { color: colors.ink, fontFamily: fonts.semibold }]}
              >
                {shared?.name ?? state.audio.sourceName}
              </Text>
              <Text numberOfLines={1} style={[type.meta, { color: colors.inkMuted }]}>
                {sharedFrom ? `from ${sharedFrom} · ` : ''}
                {recordedLabel(state.audio.recordedAt)}
              </Text>
            </View>
            <Text
              testID="shared-length"
              style={[type.small, { color: colors.ink, fontVariant: ['tabular-nums'] }]}
            >
              {durationLabel(state.audio.durationMs)}
            </Text>
          </View>
          <Text style={[type.small, { color: colors.ink, fontFamily: fonts.bold }]}>Title</Text>
          <TextInput
            testID="shared-title"
            value={title}
            onChangeText={setTitle}
            style={[
              type.body,
              styles.input,
              { color: colors.ink, borderColor: colors.edgeStrong, backgroundColor: colors.panel },
            ]}
          />
          <View style={styles.recorded}>
            <Text style={[type.small, { color: colors.inkMuted }]}>Recorded</Text>
            <Text
              testID="shared-recorded"
              style={[type.small, { color: colors.ink, fontFamily: fonts.bold }]}
            >
              {recordedLabel(state.audio.recordedAt)}
            </Text>
            <Text style={[type.small, { color: colors.inkMuted }]}>·</Text>
            <Text style={[type.small, { color: colors.inkMuted }]}>from the file</Text>
          </View>
          <View style={styles.spacer} />
          <Button
            variant="primary"
            label="Add and transcribe"
            busyLabel="Adding"
            busy={adding}
            onPress={() => void add(state.audio)}
          />
        </>
      )}
      {state.kind !== 'ready' && <View style={styles.spacer} />}
      <Tappable accessibilityRole="button" onPress={() => void cancel()} style={styles.cancel}>
        <Text
          {...chromeText}
          style={[type.body, { color: colors.inkMuted, fontFamily: fonts.bold }]}
        >
          Cancel
        </Text>
      </Tappable>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, padding: space.edge, gap: space.m },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    borderWidth: 1,
    borderRadius: radius.card,
    padding: space.m,
  },
  tile: {
    width: 40,
    height: 40,
    borderWidth: 1,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardText: { flex: 1 },
  input: {
    borderWidth: 1,
    borderRadius: radius.control,
    paddingHorizontal: space.m,
    height: size.button,
  },
  recorded: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.xs },
  spacer: { flex: 1 },
  cancel: { height: size.button, alignItems: 'center', justifyContent: 'center' },
});
