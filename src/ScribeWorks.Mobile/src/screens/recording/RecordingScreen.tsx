import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import * as Clipboard from 'expo-clipboard';
import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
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
import { ApiFailure } from '../../core/upload/RecordingsApi';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, type IconName, useTheme } from '../../theme';
import { StatePill } from '../../theme/StatePill';
import { LockScreenTag } from '../shared/LockScreenTag';
import { clockLabel } from '../../core/format/clockLabel';
import { durationLabel } from '../home/recordingRows';
import { screenTestIds } from '../screenTestIds';
import { RecordingDetailsSheet } from './RecordingDetailsSheet';
import { RecordingMenuSheet } from './RecordingMenuSheet';
import { RecordingTabs } from './RecordingTabs';
import { hasSummaryToRead, SummaryTab } from './summary/SummaryTab';
import { useSummary } from './summary/useSummary';
import {
  activeSegmentIndex,
  remainingLabel,
  retryStage,
  seekFraction,
  transcriptText,
  whenLabel,
} from './segmentLogic';
import { CleanRawSwitch } from './cleanup/CleanRawSwitch';
import {
  hasCleanText,
  textParts,
  transcriptRows,
  type TranscriptRow,
} from './cleanup/cleanSegments';
import { CleanupStatus } from './cleanup/CleanupStatus';
import { LineActions, type TranscriptLine } from './cleanup/LineActions';
import { ModeSheet } from './cleanup/ModeSheet';
import { useCleanup } from './cleanup/useCleanup';
import { WriteAsSheet } from './cleanup/WriteAsSheet';
import { IdentifyingLine } from './speakers/IdentifyingLine';
import { NameSpeakerSheet } from './speakers/NameSpeakerSheet';
import { NoSpeakersNotice } from './speakers/NoSpeakersNotice';
import { isPhoneFallback } from './speakers/PhoneSpeakersNotice';
import { PhoneSpeakersPanel } from './speakers/PhoneSpeakersPanel';
import { ProcessingSteps } from './speakers/ProcessingSteps';
import { SpeakersTranscript } from './speakers/SpeakersTranscript';
import { useSpeakers } from './speakers/useSpeakers';

// The meta row's icon for where the recording came from.
const sourceIcons: Record<SourceKind, IconName> = { mic: 'mic', file: 'file', plaud: 'device' };

// P4: the audio player, the transcript (tap a line to jump to it) and the ⋯ menu.
export function RecordingScreen({ now = () => new Date() }: { now?: () => Date }) {
  const { colors } = useTheme();
  const router = useRouter();
  const { id, notice } = useLocalSearchParams<{ id: string; notice?: string }>();
  const {
    repo,
    pipeline,
    models,
    webhooks,
    speakers,
    speakerWindows,
    uploadSettings,
    speakerRetry,
    authHeaders,
  } = useServices();
  const [rec, setRec] = useState<LocalRecording | undefined>();
  const [retryProgress, setRetryProgress] = useState<number | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);
  // The first lookup has not returned yet: until it has, the row is not "missing", it is loading.
  const [loaded, setLoaded] = useState(false);
  const [, rerender] = useState(0);
  useEffect(() => models.subscribe(() => rerender((n) => n + 1)), [models]);
  useEffect(() => uploadSettings.subscribe(() => rerender((n) => n + 1)), [uploadSettings]);
  const waitingForModel = models.state(models.selectedId()).status !== 'ready';
  const [dragFraction, setDragFraction] = useState<number | null>(null);
  const trackWidth = useRef(0);
  const dragStart = useRef(0);
  const seekTo = useRef<(fraction: number) => void>(() => undefined);
  const [segments, setSegments] = useState<Segment[]>([]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [renameError, setRenameError] = useState<string | null>(null);
  const [webhookSummary, setWebhookSummary] = useState<WebhooksSummary | null>(null);
  const [webhookError, setWebhookError] = useState<string | null>(null);
  const webhookBusy = useRef(false);
  const player = useAudioPlayer(rec?.audioUri ?? null);
  const status = useAudioPlayerStatus(player);
  const focused = useIsFocused();
  const summary = useSummary(rec?.serverId, focused);
  // Null until the person picks a tab: then the screen opens on the summary when there is one.
  const [pickedTab, setPickedTab] = useState<'summary' | 'transcript' | null>(null);
  const [copied, setCopied] = useState(false);
  const cleanup = useCleanup(rec?.serverId, focused);
  const [modeOpen, setModeOpen] = useState(false);
  // The transcript line a long press chose, and whether its Write as sheet is open.
  const [actionLine, setActionLine] = useState<TranscriptLine | null>(null);
  const [writeAsLine, setWriteAsLine] = useState<TranscriptLine | null>(null);
  const [scrollTo, setScrollTo] = useState<number | null>(null);
  const list = useRef<FlatList<TranscriptRow>>(null);
  const rows = useMemo(
    () => transcriptRows(segments, cleanup.view, cleanup.version),
    [segments, cleanup.view, cleanup.version],
  );
  const tab = pickedTab ?? (hasSummaryToRead(summary.card) ? 'summary' : 'transcript');

  useEffect(() => {
    setPickedTab(null);
  }, [id]);

  // A time tapped on the summary switches to the transcript; the list exists only then, so scroll after it mounts.
  useEffect(() => {
    if (tab !== 'transcript' || scrollTo === null) return;
    // Clean lines keep their raw segment's index, so find the row that stands for it.
    const at = rows.findIndex((r) => r.index === scrollTo);
    if (at >= 0) list.current?.scrollToIndex({ index: at, animated: false });
    setScrollTo(null);
  }, [tab, scrollTo, rows]);
  const speakerView = useSpeakers(rec?.serverId, rec?.audioUploaded);
  const [namingId, setNamingId] = useState<string | null>(null);
  // The phone's own speakers panel is showing the lines, so the plain list stays out (they would show twice).
  const [phonePanelShowing, setPhonePanelShowing] = useState(false);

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

  // P5 also shows for a phone fallback before the server has a view: with Upload audio on the audio is on its way.
  const phoneFallback = isPhoneFallback(rec.speakers) && speakersState !== 'done';
  const noticeUploading =
    rec.uploadAudioOnce === true && !rec.audioUploaded && !rec.error
      ? true
      : phoneFallback && uploadSettings.get().uploadAudio && !rec.audioUploaded;

  const startRetry = async () => {
    setRetryError(null);
    setRetryProgress(0);
    try {
      await speakerRetry.retry(rec.id, setRetryProgress);
    } catch (error) {
      setRetryError(error instanceof Error ? error.message : String(error));
    } finally {
      setRetryProgress(null);
    }
  };
  const canTryAgain = retryProgress !== null || speakerRetry.canRetry(rec);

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
    try {
      await repo.softDelete(rec.id);
    } catch (error) {
      setDeleteError(error instanceof Error ? error.message : String(error));
      return;
    }
    if (rec.audioUri) {
      const file = new File(rec.audioUri);
      if (file.exists) file.delete();
    }
    await speakerWindows.clear(rec.id);
    router.back();
  };

  const confirmDelete = () => {
    closeMenu();
    setDeleteError(null);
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

  const summaryText = summary.card?.copyText ?? null;

  const copySummary = async () => {
    closeMenu();
    if (summaryText === null) return;
    await Clipboard.setStringAsync(summaryText);
    setCopied(true);
  };

  const shareSummary = () => {
    closeMenu();
    if (summaryText !== null) void Share.share({ message: summaryText });
  };

  const playFrom = (atMs: number) => {
    void player.seekTo(atMs / 1000);
    player.play();
    const at = segments.findLastIndex((s) => s.startMs <= atMs);
    if (at >= 0) setScrollTo(at);
    setPickedTab('transcript');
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
          onPress={() => {
            setCopied(false);
            if (menuOpen) closeMenu();
            else setMenuOpen(true);
          }}
          hitSlop={8}
        >
          <Icon name="more" color={colors.ink} size={28} />
        </Pressable>
      </View>
      {deleteError && (
        <Text testID="delete-error" style={{ color: colors.danger, fontFamily: fonts.regular }}>
          {`Couldn't delete this recording. ${deleteError}`}
        </Text>
      )}
      {renameError && (
        <Text style={{ color: colors.danger, fontFamily: fonts.regular }}>{renameError}</Text>
      )}

      <View style={[styles.metaRow, rec.startedFrom === 'lockScreen' && styles.metaRowWrap]}>
        <Icon name={sourceIcons[rec.sourceKind]} color={colors.inkMuted} size={18} />
        <Text
          style={[styles.meta, styles.metaSource, { color: colors.inkMuted }]}
          numberOfLines={1}
        >
          {rec.sourceName}
        </Text>
        {rec.startedFrom === 'lockScreen' && <LockScreenTag />}
        <Text style={[styles.meta, { color: colors.inkMuted }]} numberOfLines={1}>
          {whenLabel(rec.recordedAt, now())}
        </Text>
        <Text style={[styles.meta, { color: colors.inkMuted }]} numberOfLines={1}>
          {durationLabel(rec.durationMs)}
        </Text>
      </View>
      <View style={styles.pillRow}>
        <StatePill
          stage={rec.stage}
          progress={rec.progress}
          waitingForModel={waitingForModel}
          failedIn={rec.error?.stage}
        />
      </View>
      {notice === 'already-added' && (
        <Text
          testID="already-added-note"
          style={[styles.addedNote, { color: colors.inkMuted, backgroundColor: colors.waitSoft }]}
        >
          Already added. This is the recording you added before.
        </Text>
      )}

      <RecordingMenuSheet
        open={menuOpen}
        onClose={closeMenu}
        hasSummary={summaryText !== null}
        hasTranscript={segments.length > 0}
        hasAudio={hasAudio}
        sendToWebhooks={rec.sendToWebhooks}
        webhookSummary={webhookSummary}
        webhookError={webhookError}
        onCopySummary={() => void copySummary()}
        onShareSummary={shareSummary}
        onShareTranscript={share}
        onRename={() => {
          closeMenu();
          setRenaming(rec.title);
        }}
        onTranscribeAgain={() => void transcribeAgain()}
        onDetails={() => setDetailsOpen(true)}
        onSendToWebhooksChange={(send) => void changeSendToWebhooks(send)}
        onDelete={confirmDelete}
      />

      {detailsOpen && (
        <RecordingDetailsSheet
          serverId={rec.serverId}
          transcribed={{
            deviceLabel: 'This phone',
            modelLabel: rec.engine ?? '',
            whenLabel: whenLabel(rec.uploadedAt ?? rec.createdAt, now()),
          }}
          onClose={() => setDetailsOpen(false)}
        />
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

      <RecordingTabs tab={tab} onPick={setPickedTab} />
      {copied && (
        <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>Summary copied</Text>
      )}
      {summary.failure && (
        <View style={styles.stateRow} testID="summary-retry">
          <Text style={{ color: colors.inkMuted, flex: 1, fontFamily: fonts.regular }}>
            {summary.failure === 'offline'
              ? "Can't reach your server, so the summary can't load."
              : "The summary couldn't be loaded."}
          </Text>
          <Pressable accessibilityRole="button" onPress={summary.retry}>
            <Text style={{ color: colors.signalText, fontFamily: fonts.bold }}>Try again</Text>
          </Pressable>
        </View>
      )}

      {tab === 'summary' ? (
        <SummaryTab
          serverId={rec.serverId}
          card={summary.card}
          loading={summary.loading}
          onSeek={playFrom}
          speakers={speakersRecording?.speakers.rows}
        />
      ) : (
        <>
          <CleanRawSwitch
            version={cleanup.version}
            hasCleanText={hasCleanText(cleanup.view)}
            onChange={cleanup.setVersion}
          />
          <CleanupStatus
            view={cleanup.view}
            onAction={(action) =>
              void cleanup.start(
                action.partIndex === null ? undefined : { partIndex: action.partIndex },
              )
            }
            onPickMode={() => setModeOpen(true)}
            error={cleanup.startError}
          />
          {phonePanelShowing ? null : (
            <ProcessingSteps rec={rec} waitingForModel={waitingForModel} />
          )}
          <PhoneSpeakersPanel
            rec={rec}
            playheadMs={playedMs}
            onSeek={(ms) => void player.seekTo(ms / 1000)}
            onShowing={setPhonePanelShowing}
          />
          {(speakersState === 'needs_audio' || phoneFallback || retryProgress !== null) && (
            <NoSpeakersNotice
              hasLocalAudio={hasAudio}
              uploading={noticeUploading}
              onUploadOnce={() => void uploadAudioOnce()}
              tryAgain={
                canTryAgain
                  ? {
                      progress: retryProgress,
                      error: retryError,
                      onPress: () => void startRetry(),
                    }
                  : undefined
              }
              speakers={rec.speakers}
            />
          )}
          {speakersState === 'needs_audio' &&
            rec.error?.stage === 'upload' &&
            !rec.audioUploaded && (
              <Text
                style={{ color: colors.danger, fontFamily: fonts.regular }}
                testID="audio-upload-failed"
              >
                The audio didn't upload. You can try again.
              </Text>
            )}
          {speakerView.failure && (
            <Text
              style={{ color: colors.danger, fontFamily: fonts.regular }}
              testID="speakers-failure"
            >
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
              onLineLongPress={setActionLine}
            />
          ) : phonePanelShowing ? null : (
            <FlatList
              ref={list}
              onScrollToIndexFailed={(info) =>
                list.current?.scrollToOffset({
                  offset: info.averageItemLength * info.index,
                  animated: false,
                })
              }
              data={rows}
              keyExtractor={(r) => String(r.startMs)}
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
                  accessibilityState={{ selected: item.index === playing }}
                  onPress={() => void player.seekTo(item.startMs / 1000)}
                  onLongPress={() =>
                    setActionLine({ index: item.index, startMs: item.startMs, text: item.text })
                  }
                  style={[
                    styles.segment,
                    item.paragraphStart && index > 0 && styles.paragraph,
                    item.index === playing && { backgroundColor: colors.signalSoft },
                  ]}
                >
                  <Text
                    style={[
                      styles.time,
                      item.index === playing
                        ? { color: colors.signalText, fontWeight: '700' }
                        : { color: colors.inkMuted },
                    ]}
                  >
                    {clockLabel(item.startMs)}
                  </Text>
                  <Text style={[styles.text, { color: colors.ink }]}>
                    {textParts(item.text, item.fixes).map((part, at) =>
                      part.fix ? (
                        <Text key={at} style={styles.fix}>
                          {part.text}
                        </Text>
                      ) : (
                        part.text
                      ),
                    )}
                  </Text>
                </Pressable>
              )}
            />
          )}
        </>
      )}
      <ModeSheet
        open={modeOpen}
        view={cleanup.view}
        onPick={(mode) => cleanup.start({ mode })}
        onClose={() => setModeOpen(false)}
      />
      <LineActions
        line={actionLine}
        serverId={rec.serverId}
        onWriteAs={(line) => {
          setActionLine(null);
          setWriteAsLine(line);
        }}
        onClose={() => setActionLine(null)}
      />
      <WriteAsSheet
        line={writeAsLine}
        serverId={rec.serverId}
        onClose={() => setWriteAsLine(null)}
      />
      {speakersRecording && (
        <NameSpeakerSheet
          speaker={naming}
          audio={{
            localUri: rec.audioUri,
            remoteUrl: speakersRecording.audioUrl,
            headers: {},
          }}
          prepareRemotePlay={async () => {
            try {
              return await authHeaders.headers();
            } catch (error) {
              if (error instanceof ApiFailure && error.kind === 'unauthorized') return null;
              throw error;
            }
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
  metaRowWrap: { flexWrap: 'wrap', rowGap: 2 },
  metaSource: { flexShrink: 1 },
  addedNote: { fontFamily: fonts.regular, fontSize: 15, borderRadius: 12, padding: 12 },
  pillRow: { flexDirection: 'row', marginTop: -6 },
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
  paragraph: { marginTop: 12 },
  fix: { textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  time: { width: 76, fontSize: 15, lineHeight: 28, fontFamily: mono },
  text: { flex: 1, fontSize: 20, lineHeight: 28, fontFamily: fonts.regular },
});
