import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { File } from 'expo-file-system';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Alert,
  FlatList,
  PanResponder,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { WebhooksSummary } from '../../core/webhooks/WebhooksApi';
import type { LocalRecording, Segment } from '../../core/recordings/types';
import type { SourceKind } from '../../core/sources/types';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, type IconName, useTheme } from '../../theme';
import { StatePill } from '../../theme/StatePill';
import { clockLabel } from '../../core/format/clockLabel';
import { durationLabel } from '../home/recordingRows';
import { screenTestIds } from '../screenTestIds';
import { SendToWebhooksRow } from './SendToWebhooksRow';
import {
  activeSegmentIndex,
  remainingLabel,
  retryStage,
  seekFraction,
  transcriptText,
  whenLabel,
} from './segmentLogic';
import { IdentifyingLine } from './speakers/IdentifyingLine';
import { NameSpeakerSheet } from './speakers/NameSpeakerSheet';
import { NoSpeakersNotice } from './speakers/NoSpeakersNotice';
import { SpeakersTranscript } from './speakers/SpeakersTranscript';
import { useSpeakers } from './speakers/useSpeakers';

// The meta row's icon for where the recording came from.
const sourceIcons: Record<SourceKind, IconName> = { mic: 'mic', file: 'file', plaud: 'device' };

// P4: the audio player, the transcript (tap a line to jump to it) and the ⋯ menu.
export function RecordingScreen({ now = () => new Date() }: { now?: () => Date }) {
  const { colors } = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { repo, pipeline, models, webhooks, speakers, session } = useServices();
  const [rec, setRec] = useState<LocalRecording | undefined>();
  // The first lookup has not returned yet: until it has, the row is not "missing", it is loading.
  const [loaded, setLoaded] = useState(false);
  const [, rerender] = useState(0);
  useEffect(() => models.subscribe(() => rerender((n) => n + 1)), [models]);
  const waitingForModel = models.state(models.selectedId()).status !== 'ready';
  const [dragFraction, setDragFraction] = useState<number | null>(null);
  const trackWidth = useRef(0);
  const dragStart = useRef(0);
  const seekTo = useRef<(fraction: number) => void>(() => undefined);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [webhookSummary, setWebhookSummary] = useState<WebhooksSummary | null>(null);
  const [webhookError, setWebhookError] = useState<string | null>(null);
  const webhookBusy = useRef(false);
  const player = useAudioPlayer(rec?.audioUri ?? null);
  const status = useAudioPlayerStatus(player);
  const speakerView = useSpeakers(rec?.serverId, rec?.audioUploaded);
  const [namingId, setNamingId] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    // A new id starts unloaded, so the last recording's state never shows as this one's "not found".
    setLoaded(false);
    const load = () =>
      void Promise.all([repo.get(id), repo.segments(id)]).then(([row, segs]) => {
        if (!live) return;
        setRec(row);
        setSegments(segs);
        setLoaded(true);
      });
    load();
    const off = repo.subscribe(load);
    return () => {
      live = false;
      off();
    };
  }, [repo, id]);

  // The counts under the switch are read when the menu opens; when they can't be read the line is generic.
  useEffect(() => {
    if (!menuOpen) return;
    let live = true;
    webhooks.summary().then(
      (summary) => live && setWebhookSummary(summary),
      () => live && setWebhookSummary(null),
    );
    return () => {
      live = false;
    };
  }, [menuOpen, webhooks]);

  const durationMs = rec?.durationMs ?? 0;
  seekTo.current = (fraction) => void player.seekTo((fraction * durationMs) / 1000);
  // Tap or drag on the track seeks. The thumb and the fill ignore touches, so locationX is the track's.
  const pan = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        onPanResponderGrant: (e) => {
          dragStart.current = e.nativeEvent.locationX;
          setDragFraction(seekFraction(dragStart.current, trackWidth.current));
        },
        onPanResponderMove: (_e, g) =>
          setDragFraction(seekFraction(dragStart.current + g.dx, trackWidth.current)),
        onPanResponderRelease: (_e, g) => {
          seekTo.current(seekFraction(dragStart.current + g.dx, trackWidth.current));
          setDragFraction(null);
        },
        onPanResponderTerminate: () => setDragFraction(null),
      }),
    [],
  );

  if (!loaded) {
    return (
      <View
        style={[styles.root, { backgroundColor: colors.ground }]}
        testID={screenTestIds.recording}
      />
    );
  }

  if (!rec || rec.deletedAt) {
    return (
      <View
        style={[styles.root, styles.center, { backgroundColor: colors.ground }]}
        testID={screenTestIds.recording}
      >
        <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>
          This recording is not on the phone.
        </Text>
      </View>
    );
  }

  const hasAudio = rec.audioUri !== null;
  const playedMs = (status.currentTime ?? 0) * 1000;
  const playing = activeSegmentIndex(segments, playedMs);
  const fraction = dragFraction ?? (durationMs > 0 ? Math.min(1, playedMs / durationMs) : 0);
  const shownMs = dragFraction === null ? playedMs : dragFraction * durationMs;

  const closeMenu = () => {
    setMenuOpen(false);
    setWebhookError(null);
  };

  const speakersState = speakerView.state;
  const speakersRecording = speakerView.view;
  const playingSpeakerLine = speakersRecording
    ? activeSegmentIndex(speakersRecording.segments, playedMs)
    : -1;
  const naming = speakersRecording?.speakers.rows.find((r) => r.id === namingId) ?? null;

  const uploadAudioOnce = async () => {
    await repo.update(rec.id, { uploadAudioOnce: true });
    pipeline.kick();
  };

  const saveRename = async () => {
    try {
      await repo.rename(rec.id, renaming ?? '');
      setRenaming(null);
      setRenameError(null);
    } catch (error) {
      setRenameError(error instanceof Error ? error.message : String(error));
    }
  };

  const transcribeAgain = async () => {
    closeMenu();
    await repo.clearSegments(rec.id);
    await repo.update(rec.id, { stage: 'queued', progress: 0, error: undefined });
    pipeline.kick();
  };

  const retry = async () => {
    await repo.update(rec.id, {
      stage: retryStage(rec.error?.stage),
      progress: 0,
      error: undefined,
    });
    pipeline.kick();
  };

  const remove = async () => {
    await repo.softDelete(rec.id);
    if (rec.audioUri) {
      const file = new File(rec.audioUri);
      if (file.exists) file.delete();
    }
    router.back();
  };

  const confirmDelete = () => {
    closeMenu();
    Alert.alert(
      'Delete this recording?',
      'It is removed from this phone. Any copy on your server stays until you delete it on the web.',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Delete', style: 'destructive', onPress: () => void remove() },
      ],
    );
  };

  const share = () => {
    closeMenu();
    void Share.share({ message: transcriptText(rec.title, segments) });
  };

  // Before the upload the choice is only stored (the upload carries it). After it, the server hears first.
  const changeSendToWebhooks = async (send: boolean) => {
    if (webhookBusy.current) return;
    webhookBusy.current = true;
    setWebhookError(null);
    try {
      if (rec.serverId) {
        try {
          await webhooks.setSendToWebhooks(rec.serverId, send);
        } catch {
          setWebhookError("Couldn't reach the server. Try again when you're online.");
          return;
        }
      }
      try {
        await repo.update(rec.id, { sendToWebhooks: send });
      } catch {
        setWebhookError("Couldn't save the change on this phone. Try again.");
      }
    } finally {
      webhookBusy.current = false;
    }
  };

  const menu: { label: string; onPress: () => void; hidden?: boolean }[] = [
    {
      label: 'Rename',
      onPress: () => {
        closeMenu();
        setRenaming(rec.title);
      },
    },
    { label: 'Share transcript', onPress: share, hidden: segments.length === 0 },
    { label: 'Transcribe again', onPress: () => void transcribeAgain(), hidden: !hasAudio },
  ];

  return (
    <View
      style={[styles.root, { backgroundColor: colors.ground }]}
      testID={screenTestIds.recording}
    >
      <View style={styles.header}>
        {renaming === null ? (
          <Text style={[styles.title, { color: colors.ink }]} numberOfLines={1}>
            {rec.title}
          </Text>
        ) : (
          <View style={styles.renameRow}>
            <TextInput
              testID="rename-input"
              value={renaming}
              onChangeText={setRenaming}
              autoFocus
              style={[styles.input, { color: colors.ink, borderColor: colors.edgeStrong }]}
            />
            <Pressable accessibilityRole="button" onPress={() => void saveRename()}>
              <Text style={{ color: colors.signalText, fontFamily: fonts.bold }}>Save</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                setRenaming(null);
                setRenameError(null);
              }}
            >
              <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>Cancel</Text>
            </Pressable>
          </View>
        )}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="More"
          onPress={() => (menuOpen ? closeMenu() : setMenuOpen(true))}
          hitSlop={8}
        >
          <Icon name="more" color={colors.ink} size={28} />
        </Pressable>
      </View>
      {renameError && (
        <Text style={{ color: colors.danger, fontFamily: fonts.regular }}>{renameError}</Text>
      )}

      <View style={styles.metaRow}>
        <Icon name={sourceIcons[rec.sourceKind]} color={colors.inkMuted} size={18} />
        <Text
          style={[styles.meta, styles.metaSource, { color: colors.inkMuted }]}
          numberOfLines={1}
        >
          {rec.sourceName}
        </Text>
        <Text style={[styles.meta, { color: colors.inkMuted }]} numberOfLines={1}>
          {whenLabel(rec.recordedAt, now())}
        </Text>
        <Text style={[styles.meta, { color: colors.inkMuted }]} numberOfLines={1}>
          {durationLabel(rec.durationMs)}
        </Text>
        <View style={styles.pillSlot}>
          <StatePill
            stage={rec.stage}
            progress={rec.progress}
            waitingForModel={waitingForModel}
            failedIn={rec.error?.stage}
          />
        </View>
      </View>

      {menuOpen && (
        <View
          style={[styles.menu, { backgroundColor: colors.panel, borderColor: colors.edge }]}
          testID="recording-menu"
        >
          {menu
            .filter((item) => !item.hidden)
            .map((item) => (
              <Pressable
                key={item.label}
                accessibilityRole="button"
                onPress={item.onPress}
                style={styles.menuItem}
              >
                <Text style={{ color: colors.ink, fontFamily: fonts.semibold }}>{item.label}</Text>
              </Pressable>
            ))}
          <SendToWebhooksRow
            value={rec.sendToWebhooks}
            summary={webhookSummary}
            error={webhookError}
            onChange={(send) => void changeSendToWebhooks(send)}
          />
          <Pressable accessibilityRole="button" onPress={confirmDelete} style={styles.menuItem}>
            <Text style={{ color: colors.danger, fontFamily: fonts.semibold }}>Delete</Text>
          </Pressable>
        </View>
      )}

      {rec.stage === 'failed' && (
        <View style={styles.stateRow}>
          <Text style={{ color: colors.danger, flex: 1, fontFamily: fonts.regular }}>
            {rec.error?.message}
          </Text>
          <Pressable accessibilityRole="button" onPress={() => void retry()}>
            <Text style={{ color: colors.signalText, fontFamily: fonts.bold }}>Retry</Text>
          </Pressable>
        </View>
      )}

      {hasAudio ? (
        <View
          style={[styles.player, { backgroundColor: colors.panel, borderColor: colors.edge }]}
          testID="recording-player"
        >
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={status.playing ? 'Pause' : 'Play'}
            onPress={() => (status.playing ? player.pause() : player.play())}
            style={[styles.playButton, { backgroundColor: colors.ink }]}
          >
            <Icon name={status.playing ? 'pause' : 'play'} color={colors.ground} size={40} />
          </Pressable>
          <View style={styles.scrub}>
            <View
              {...pan.panHandlers}
              onLayout={(e) => {
                trackWidth.current = e.nativeEvent.layout.width;
              }}
              accessibilityRole="adjustable"
              accessibilityLabel="Seek"
              testID="recording-scrubber"
              style={styles.trackHit}
            >
              <View pointerEvents="none" style={[styles.track, { backgroundColor: colors.edge }]} />
              <View
                pointerEvents="none"
                style={[styles.fill, { backgroundColor: colors.ink, width: `${fraction * 100}%` }]}
              />
              <View
                pointerEvents="none"
                style={[styles.thumb, { backgroundColor: colors.ink, left: `${fraction * 100}%` }]}
              />
            </View>
            <View style={styles.times}>
              <Text style={[styles.meta, { color: colors.ink }]}>{clockLabel(shownMs)}</Text>
              <Text style={[styles.meta, { color: colors.ink }]}>
                {remainingLabel(shownMs, rec.durationMs)}
              </Text>
            </View>
          </View>
        </View>
      ) : (
        <Text
          style={{ color: colors.inkMuted, fontFamily: fonts.regular }}
          testID="audio-on-server"
        >
          Audio is on your server
        </Text>
      )}

      {speakersState === 'needs_audio' && (
        <NoSpeakersNotice
          hasLocalAudio={hasAudio}
          uploading={rec.uploadAudioOnce === true && !rec.audioUploaded && !rec.error}
          onUploadOnce={() => void uploadAudioOnce()}
        />
      )}
      {speakersState === 'needs_audio' && rec.error?.stage === 'upload' && !rec.audioUploaded && (
        <Text
          style={{ color: colors.danger, fontFamily: fonts.regular }}
          testID="audio-upload-failed"
        >
          The audio didn't upload. You can try again.
        </Text>
      )}
      {speakerView.failure && (
        <Text style={{ color: colors.danger, fontFamily: fonts.regular }} testID="speakers-failure">
          {speakerView.failure.kind === 'pending'
            ? 'Speakers will show once an admin approves this phone.'
            : "Speakers couldn't be loaded from your server."}
        </Text>
      )}
      {(speakersState === 'queued' ||
        speakersState === 'running' ||
        speakersState === 'failed') && <IdentifyingLine state={speakersState} />}

      {speakersState === 'done' && speakersRecording ? (
        <SpeakersTranscript
          view={speakersRecording}
          playheadMs={playedMs}
          playingIndex={playingSpeakerLine}
          onSeek={(ms) => void player.seekTo(ms / 1000)}
          onName={setNamingId}
        />
      ) : (
        <FlatList
          data={segments}
          keyExtractor={(s) => String(s.startMs)}
          extraData={playing}
          ItemSeparatorComponent={() => <View style={styles.gap} />}
          ListEmptyComponent={
            <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>
              No transcript on the phone yet.
            </Text>
          }
          renderItem={({ item, index }) => (
            <Pressable
              testID={`segment-${index}`}
              accessibilityRole="button"
              accessibilityState={{ selected: index === playing }}
              onPress={() => void player.seekTo(item.startMs / 1000)}
              style={[styles.segment, index === playing && { backgroundColor: colors.signalSoft }]}
            >
              <Text
                style={[
                  styles.time,
                  index === playing
                    ? { color: colors.signalText, fontWeight: '700' }
                    : { color: colors.inkMuted },
                ]}
              >
                {clockLabel(item.startMs)}
              </Text>
              <Text style={[styles.text, { color: colors.ink }]}>{item.text}</Text>
            </Pressable>
          )}
        />
      )}
      {speakersRecording && (
        <NameSpeakerSheet
          speaker={naming}
          audio={{
            localUri: rec.audioUri,
            remoteUrl: speakersRecording.audioUrl,
            headers: bearerHeader(session.get()?.secret),
          }}
          names={(prefix) => speakers.names(prefix)}
          onSave={async (name) => {
            if (!naming) return;
            await speakerView.rename(naming.id, name);
            setNamingId(null);
          }}
          onClose={() => setNamingId(null)}
        />
      )}
    </View>
  );
}

// The sign-in header to play the server's audio with.
function bearerHeader(secret: string | undefined): Record<string, string> {
  return secret ? { Authorization: `Bearer ${secret}` } : {};
}

const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 20, paddingTop: 8, gap: 14 },
  center: { alignItems: 'center', justifyContent: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  title: { flex: 1, fontSize: 24, lineHeight: 30, fontFamily: fonts.bold },
  renameRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12 },
  input: { flex: 1, borderWidth: 1, borderRadius: 8, padding: 8, fontSize: 17 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  meta: { fontSize: 15, lineHeight: 18, fontFamily: fonts.regular, flexShrink: 0 },
  metaSource: { flexShrink: 1 },
  pillSlot: { flexShrink: 0, marginLeft: 'auto' },
  menu: { borderWidth: 1, borderRadius: 12, overflow: 'hidden' },
  menuItem: { padding: 14 },
  stateRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  player: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    borderWidth: 1,
    borderRadius: 20,
    padding: 14,
  },
  playButton: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrub: { flex: 1, gap: 6 },
  trackHit: { height: 32, justifyContent: 'center' },
  track: { height: 6, borderRadius: 3 },
  fill: { position: 'absolute', left: 0, height: 6, borderRadius: 3 },
  thumb: { position: 'absolute', width: 22, height: 22, borderRadius: 11, marginLeft: -11 },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  gap: { height: 4 },
  segment: {
    flexDirection: 'row',
    gap: 20,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  time: { width: 76, fontSize: 15, lineHeight: 28, fontFamily: mono },
  text: { flex: 1, fontSize: 20, lineHeight: 28, fontFamily: fonts.regular },
});
