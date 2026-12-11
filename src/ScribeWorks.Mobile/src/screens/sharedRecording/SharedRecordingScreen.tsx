/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-modal, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import {
  FlatList,
  Modal,
  PanResponder,
  Platform,
  Pressable,
  Share,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { clockLabel } from '../../core/format/clockLabel';
import type { Segment } from '../../core/recordings/types';
import type { RecordingSpeakers } from '../../core/speakers/SpeakersApi';
import { ApiFailure, type ServerRecordingPage } from '../../core/upload/RecordingsApi';
import { refreshMe } from '../../session/refreshMe';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, type IconName, useTheme } from '../../theme';
import {
  activeSegmentIndex,
  remainingLabel,
  seekFraction,
  transcriptText,
} from '../recording/segmentLogic';
import { RecordingTabs, type RecordingTab } from '../recording/RecordingTabs';
import { SpeakersTranscript } from '../recording/speakers/SpeakersTranscript';
import { hasSummaryToRead, SummaryTab } from '../recording/summary/SummaryTab';
import { screenTestIds } from '../screenTestIds';

type Load =
  | { kind: 'loading' }
  | { kind: 'ready'; page: ServerRecordingPage }
  | { kind: 'no-access' }
  | { kind: 'offline' }
  | { kind: 'failed' };

export const NO_ACCESS_MESSAGE = "You don't have access to this recording any more.";
export const OFFLINE_MESSAGE = "You're offline. Connect to the internet and try again.";

// The server sends only each line's start; a line runs until the next one starts.
function toSegments(page: ServerRecordingPage): Segment[] {
  return page.segments.map((s, i) => ({
    startMs: s.startMs,
    endMs: page.segments[i + 1]?.startMs ?? Number.MAX_SAFE_INTEGER,
    text: s.text,
  }));
}

// P13 -> P4: someone else's recording, read-only and played from the server. Nothing is copied to the phone (D9),
// and only the owner downloads audio (D7), so the player streams and there is no rename, re-transcribe, delete or
// audio share.
export function SharedRecordingScreen() {
  const { colors } = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { api, session } = useServices();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const page = load.kind === 'ready' ? load.page : null;
  const hasAudio = page !== null && page.audioUrl !== null;
  const source = useMemo(() => (hasAudio ? api.audioSource(id) : null), [api, id, hasAudio]);
  const player = useAudioPlayer(source);
  const status = useAudioPlayerStatus(player);
  const [dragFraction, setDragFraction] = useState<number | null>(null);
  const [pickedTab, setPickedTab] = useState<RecordingTab | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const pendingAction = useRef<(() => void) | null>(null);
  const trackWidth = useRef(0);
  const dragStart = useRef(0);
  const durationMs = (status.duration ?? 0) * 1000;
  const seekTo = useRef<(fraction: number) => void>(() => undefined);
  seekTo.current = (fraction) => void player.seekTo((fraction * durationMs) / 1000);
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

  useEffect(() => {
    let live = true;
    setLoad({ kind: 'loading' });
    api.getRecording(id).then(
      (loaded) => live && setLoad({ kind: 'ready', page: loaded }),
      (e: unknown) => {
        if (!live) return;
        if (e instanceof ApiFailure && e.kind === 'client' && e.status === 404)
          return setLoad({ kind: 'no-access' });
        // A refused session goes through the same re-check the gate uses, so a session the server ended signs out.
        if (e instanceof ApiFailure && e.kind === 'unauthorized')
          void refreshMe(session, () => api.me());
        setLoad({ kind: e instanceof ApiFailure && e.kind === 'offline' ? 'offline' : 'failed' });
      },
    );
    return () => {
      live = false;
    };
  }, [api, session, id, attempt]);

  const root = [styles.root, { backgroundColor: colors.ground }];

  if (load.kind === 'loading') return <View style={root} testID={screenTestIds.sharedRecording} />;

  if (load.kind !== 'ready') {
    const message =
      load.kind === 'no-access'
        ? NO_ACCESS_MESSAGE
        : load.kind === 'offline'
          ? OFFLINE_MESSAGE
          : "Couldn't load this recording. Try again.";
    return (
      <View style={[...root, styles.center]} testID={screenTestIds.sharedRecording}>
        <Icon name="warning" color={colors.inkMuted} size={40} />
        <Text style={[styles.message, { color: colors.ink }]}>{message}</Text>
        {load.kind === 'no-access' ? (
          <Pressable accessibilityRole="button" onPress={() => router.back()} style={styles.action}>
            <Text style={{ color: colors.signalText, fontFamily: fonts.bold }}>Back</Text>
          </Pressable>
        ) : (
          <Pressable
            accessibilityRole="button"
            onPress={() => setAttempt((n) => n + 1)}
            style={styles.action}
          >
            <Text style={{ color: colors.signalText, fontFamily: fonts.bold }}>Try again</Text>
          </Pressable>
        )}
      </View>
    );
  }

  const rec = load.page;
  const segments = toSegments(rec);
  const playedMs = (status.currentTime ?? 0) * 1000;
  const playing = activeSegmentIndex(segments, playedMs);
  const fraction = dragFraction ?? (durationMs > 0 ? Math.min(1, playedMs / durationMs) : 0);
  const shownMs = dragFraction === null ? playedMs : dragFraction * durationMs;

  // D16: the card for a viewer is shown only when there is a summary to read (ready or running).
  const hasSummary = hasSummaryToRead(rec.summary);
  const tab: RecordingTab = hasSummary ? (pickedTab ?? 'summary') : 'transcript';
  const summaryText = rec.summary.state === 'ready' ? rec.summary.copyText : null;
  const speakerView: RecordingSpeakers | null =
    rec.speakers.state === 'done' && rec.speakers.rows.length > 0
      ? { speakers: rec.speakers, segments: rec.segments, audioUrl: rec.audioUrl }
      : null;
  const seekMs = (atMs: number) => void player.seekTo(atMs / 1000);

  // iOS can't present the share sheet while a Modal is still closing, so actions wait for onDismiss there.
  const runMenu = (action: () => void) => {
    if (Platform.OS === 'ios') {
      pendingAction.current = action;
      setMenuOpen(false);
      return;
    }
    setMenuOpen(false);
    action();
  };
  const shareTranscript = () => void Share.share({ message: transcriptText(rec.title, segments) });
  const copySummary = () => {
    if (summaryText !== null) void Clipboard.setStringAsync(summaryText);
  };
  const shareSummary = () => {
    if (summaryText !== null) void Share.share({ message: summaryText });
  };

  return (
    <View style={root} testID={screenTestIds.sharedRecording}>
      <View style={styles.titleRow}>
        <Text style={[styles.title, styles.titleText, { color: colors.ink }]} numberOfLines={2}>
          {rec.title}
        </Text>
        {(segments.length > 0 || summaryText !== null) && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="More"
            onPress={() => setMenuOpen(true)}
            hitSlop={8}
          >
            <Icon name="more" color={colors.ink} size={28} />
          </Pressable>
        )}
      </View>
      <View
        style={[styles.banner, { backgroundColor: colors.infoSoft }]}
        testID="shared-banner"
        accessibilityLabel={`Shared by ${rec.ownerName}, view only`}
        accessible
      >
        <Icon name="share" color={colors.info} size={20} />
        <Text style={[styles.bannerText, { color: colors.info }]}>
          {`Shared by ${rec.ownerName} · view only`}
        </Text>
      </View>
      <View style={styles.metaRow}>
        <Text style={[styles.meta, { color: colors.inkMuted }]}>{rec.recordedLabel}</Text>
        <Text style={[styles.meta, { color: colors.inkMuted }]}>{rec.lengthLabel}</Text>
      </View>
      {rec.sharedLabel && (
        <Text style={[styles.meta, { color: colors.inkMuted }]}>{rec.sharedLabel}</Text>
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
                {remainingLabel(shownMs, durationMs)}
              </Text>
            </View>
          </View>
        </View>
      ) : (
        <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>
          This recording has no audio.
        </Text>
      )}

      {hasSummary && <RecordingTabs tab={tab} onPick={setPickedTab} />}

      {tab === 'summary' ? (
        <SummaryTab
          serverId={rec.id}
          card={rec.summary}
          loading={false}
          onSeek={seekMs}
          speakers={rec.speakers.rows}
          readOnly
        />
      ) : speakerView ? (
        <SpeakersTranscript
          view={speakerView}
          playheadMs={playedMs}
          playingIndex={playing}
          onSeek={seekMs}
        />
      ) : (
        <FlatList
          data={segments}
          keyExtractor={(s) => String(s.startMs)}
          extraData={playing}
          ItemSeparatorComponent={() => <View style={styles.gap} />}
          ListEmptyComponent={
            <Text style={{ color: colors.inkMuted, fontFamily: fonts.regular }}>
              No transcript yet.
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

      <Modal
        visible={menuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setMenuOpen(false)}
        onDismiss={() => {
          const action = pendingAction.current;
          pendingAction.current = null;
          action?.();
        }}
      >
        <View style={styles.backdrop} testID="shared-recording-menu">
          <Pressable
            accessibilityLabel="Close menu"
            accessibilityRole="button"
            style={StyleSheet.absoluteFill}
            onPress={() => setMenuOpen(false)}
          />
          <View style={[styles.sheet, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
            {summaryText !== null && (
              <MenuRow icon="copy" label="Copy summary" onPress={() => runMenu(copySummary)} />
            )}
            {summaryText !== null && (
              <MenuRow icon="share" label="Share summary" onPress={() => runMenu(shareSummary)} />
            )}
            {segments.length > 0 && (
              <MenuRow
                icon="share"
                label="Share transcript"
                onPress={() => runMenu(shareTranscript)}
              />
            )}
          </View>
        </View>
      </Modal>
    </View>
  );
}

function MenuRow({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={styles.menuRow}
    >
      <Icon name={icon} color={colors.inkMuted} size={22} />
      <Text style={[styles.menuLabel, { color: colors.ink }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 20, paddingTop: 8, gap: 14 },
  center: { alignItems: 'center', justifyContent: 'center' },
  message: { fontSize: 18, lineHeight: 26, fontFamily: fonts.regular, textAlign: 'center' },
  action: { paddingVertical: 10, alignSelf: 'flex-start' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  bannerText: { fontFamily: fonts.regular, fontSize: 16 },
  titleRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  titleText: { flex: 1 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
    paddingVertical: 12,
    paddingBottom: 24,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  menuLabel: { fontFamily: fonts.regular, fontSize: 18 },
  title: { fontSize: 24, lineHeight: 30, fontFamily: fonts.bold },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 10, flexWrap: 'wrap' },
  meta: { fontSize: 15, lineHeight: 18, fontFamily: fonts.regular },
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
  time: { width: 76, fontSize: 15, lineHeight: 28, fontFamily: 'monospace' },
  text: { flex: 1, fontSize: 20, lineHeight: 28, fontFamily: fonts.regular },
});
