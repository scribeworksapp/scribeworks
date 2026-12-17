import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { serverSpeakersShown } from '../../core/speakers/serverSpeakersShown';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as Clipboard from 'expo-clipboard';
import { FlatList, PanResponder, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { playerClock } from '../../core/format/playerClock';
import type { Segment } from '../../core/recordings/types';
import type { RecordingSpeakers } from '../../core/speakers/SpeakersApi';
import { ApiFailure, type ServerRecordingPage } from '../../core/upload/RecordingsApi';
import { refreshMe } from '../../session/refreshMe';
import { useServices } from '../../services/ServicesProvider';
import {
  BottomSheet,
  Button,
  chromeText,
  Icon,
  IconButton,
  mono,
  radius,
  SheetRow,
  size,
  space,
  Tappable,
  type,
  useTheme,
} from '../../theme';
import { durationLabel } from '../home/recordingRows';
import {
  activeSegmentIndex,
  remainingLabel,
  seekFraction,
  transcriptText,
} from '../recording/segmentLogic';
import { RecordingTabs, type RecordingTab } from '../recording/RecordingTabs';
import { SummaryTemplateLabel } from '../recording/SummaryTabAccessory';
import { tagName } from '../recording/languages/languageSummary';
import { LineTag } from '../recording/languages/LineTag';
import { SpeakersTranscript } from '../recording/speakers/SpeakersTranscript';
import { hasSummaryToRead, SummaryTab } from '../recording/summary/SummaryTab';
import { TranscriptPlaceholders } from '../recording/TranscriptPlaceholders';
import { screenTestIds } from '../screenTestIds';
import { readSharedPreview } from './sharedPreview';
import { playerOptions, ScrubberTrack } from '../recording/ScrubberTrack';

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

// The owner's initials, their name, when and how long, and the View only pill: one line under the nav bar.
function SharedMeta({
  ownerName,
  recordedLabel,
  lengthLabel,
  languagesLabel,
}: {
  ownerName: string;
  recordedLabel: string;
  lengthLabel: string;
  // "English, Thai"; an older server sends none.
  languagesLabel?: string | null;
}) {
  const { colors } = useTheme();
  const initials = ownerName
    .split(/\s+/)
    .map((word) => word.charAt(0))
    .slice(0, 2)
    .join('')
    .toUpperCase();
  return (
    <View
      style={styles.metaRow}
      testID="shared-banner"
      accessibilityLabel={`Shared by ${ownerName}, view only`}
      accessible
    >
      <View style={[styles.avatar, { backgroundColor: colors.infoSoft }]}>
        <Text {...chromeText} style={[type.caption, { color: colors.info }]}>
          {initials}
        </Text>
      </View>
      <Text
        numberOfLines={1}
        testID="shared-meta-text"
        style={[type.small, styles.metaText, { color: colors.inkMuted }]}
      >
        {`${ownerName} · ${recordedLabel} · ${lengthLabel}${languagesLabel ? ` · ${languagesLabel}` : ''}`}
      </Text>
      <View style={[styles.pill, { backgroundColor: colors.infoSoft }]} testID="view-only-pill">
        <Text {...chromeText} style={[type.caption, { color: colors.info }]}>
          View only
        </Text>
      </View>
    </View>
  );
}

// P13 -> P4: someone else's recording, read-only and played from the server. Nothing is copied to the phone (D9),
// and only the owner downloads audio (D7), so the player streams and there is no rename, re-transcribe, delete or
// audio share.
export function SharedRecordingScreen() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const params = useLocalSearchParams<{ id: string }>();
  const { id } = params;
  const preview = readSharedPreview(params);
  const { api, session } = useServices();
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const page = load.kind === 'ready' ? load.page : null;
  const hasAudio = page !== null && page.audioUrl !== null;
  const source = useMemo(() => (hasAudio ? api.audioSource(id) : null), [api, id, hasAudio]);
  const player = useAudioPlayer(source, playerOptions);
  const status = useAudioPlayerStatus(player);
  const [dragFraction, setDragFraction] = useState<number | null>(null);
  const [pickedTab, setPickedTab] = useState<RecordingTab | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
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

  // The stack leaves this route's bottom to it (routeRules docksBottom): the docked player pads itself by the navigation
  // bar's height in its own colour, and every other state keeps clear of the bar here.
  const docked = hasAudio;
  const root = [
    styles.root,
    { backgroundColor: colors.ground, paddingBottom: docked ? 0 : insets.bottom },
  ];

  // The first frame: the row's title and owner line from the list, and grey lines where the transcript will be.
  if (load.kind === 'loading') {
    return (
      <View style={root} testID={screenTestIds.sharedRecording}>
        {preview && (
          <>
            <Stack.Screen options={{ title: preview.title }} />
            <SharedMeta
              ownerName={preview.ownerName}
              recordedLabel={preview.recordedLabel}
              lengthLabel={preview.lengthLabel}
            />
            <TranscriptPlaceholders />
          </>
        )}
      </View>
    );
  }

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
        <Text style={[type.title, styles.message, { color: colors.ink }]}>{message}</Text>
        <Button
          variant="quiet"
          label={load.kind === 'no-access' ? 'Back' : 'Try again'}
          onPress={load.kind === 'no-access' ? () => router.back() : () => setAttempt((n) => n + 1)}
        />
      </View>
    );
  }

  const rec = load.page;
  const segments = toSegments(rec);
  // The tag the server put on each line of a mixed recording; an older server sends none.
  const tagOf = (index: number) => rec.segments[index]?.languageTag ?? null;
  const playedMs = (status.currentTime ?? 0) * 1000;
  const playing = activeSegmentIndex(segments, playedMs);
  const fraction = dragFraction ?? (durationMs > 0 ? Math.min(1, playedMs / durationMs) : 0);
  const shownMs = dragFraction === null ? playedMs : dragFraction * durationMs;

  // D16: the card for a viewer is shown only when there is a summary to read (ready or running).
  const hasSummary = hasSummaryToRead(rec.summary);
  const tab: RecordingTab = hasSummary ? (pickedTab ?? 'summary') : 'transcript';
  const summaryText = rec.summary.state === 'ready' ? rec.summary.copyText : null;
  const speakerView: RecordingSpeakers | null =
    rec.speakers.rows.length > 0 &&
    serverSpeakersShown(rec.speakers.state, rec.speakers.rows.length)
      ? { speakers: rec.speakers, segments: rec.segments, audioUrl: rec.audioUrl }
      : null;
  const seekMs = (atMs: number) => void player.seekTo(atMs / 1000);

  // The sheet closes first, then the action runs: the share sheet opens over the app, not over our sheet.
  const runMenu = (action: () => void) => {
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

  const hasMenu = segments.length > 0 || summaryText !== null;
  const clockWidth = segments.some((s) => s.startMs >= 3_600_000) ? 56 : 44;

  // Under the tab row when there is a summary (it cross-fades on a tab change), else on its own.
  const content = (
    <View style={styles.body}>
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
          ListEmptyComponent={
            <Text style={[type.body, { color: colors.inkMuted }]}>No transcript yet.</Text>
          }
          renderItem={({ item, index }) => (
            <Tappable
              testID={`segment-${index}`}
              accessibilityRole="button"
              accessibilityLabel={
                tagOf(index)
                  ? `${durationLabel(item.startMs)}, ${item.text}, ${tagName(tagOf(index) ?? '')}`
                  : undefined
              }
              accessibilityState={{ selected: index === playing }}
              onPress={() => void player.seekTo(item.startMs / 1000)}
              style={[styles.segment, index === playing && { backgroundColor: colors.signalSoft }]}
            >
              <Text
                style={[
                  type.meta,
                  styles.time,
                  { width: clockWidth, fontFamily: mono },
                  // The playing line keeps the mono clock so the column doesn't shift; only its colour changes.
                  { color: index === playing ? colors.signalText : colors.inkMuted },
                ]}
              >
                {durationLabel(item.startMs)}
              </Text>
              <Text style={[type.transcript, styles.text, { color: colors.ink }]}>
                {tagOf(index) ? (
                  <>
                    {item.text}
                    <LineTag tag={tagOf(index)} />
                  </>
                ) : (
                  item.text
                )}
              </Text>
            </Tappable>
          )}
        />
      )}
    </View>
  );

  return (
    <View style={root} testID={screenTestIds.sharedRecording}>
      <Stack.Screen
        options={{
          title: rec.title,
          headerRight: hasMenu
            ? () => (
                <IconButton
                  icon="more"
                  accessibilityLabel="More"
                  onPress={() => setMenuOpen(true)}
                />
              )
            : undefined,
        }}
      />
      <SharedMeta
        ownerName={rec.ownerName}
        recordedLabel={rec.recordedLabel}
        lengthLabel={rec.lengthLabel}
        languagesLabel={rec.languages?.label}
      />
      {rec.sharedLabel && (
        <Text style={[type.small, { color: colors.inkMuted }]}>{rec.sharedLabel}</Text>
      )}

      {hasSummary ? (
        <RecordingTabs
          tab={tab}
          onPick={setPickedTab}
          right={tab === 'summary' ? <SummaryTemplateLabel card={rec.summary} /> : undefined}
        >
          {content}
        </RecordingTabs>
      ) : (
        content
      )}

      {hasAudio ? (
        <View
          style={[
            styles.player,
            {
              backgroundColor: colors.panel,
              borderColor: colors.edge,
              height: size.miniPlayer + insets.bottom,
              paddingBottom: insets.bottom,
            },
          ]}
          testID="recording-player"
        >
          <Tappable
            accessibilityRole="button"
            accessibilityLabel={status.playing ? 'Pause' : 'Play'}
            onPress={() => (status.playing ? player.pause() : player.play())}
            style={[styles.playButton, { backgroundColor: colors.ink }]}
          >
            <Icon name={status.playing ? 'pause' : 'play'} color={colors.ground} size={24} />
          </Tappable>
          <View style={styles.scrub}>
            <ScrubberTrack
              fraction={fraction}
              playing={status.playing}
              dragging={dragFraction !== null}
              durationMs={durationMs}
              panHandlers={pan.panHandlers}
              onWidth={(width) => {
                trackWidth.current = width;
              }}
              color={colors.ink}
              trackColor={colors.edge}
              thumbSize={14}
              trackHeight={4}
              hitHeight={24}
            />
            <View style={styles.times} testID="player-times">
              <Text
                testID="player-elapsed"
                style={[type.meta, { color: colors.ink, fontFamily: mono }]}
              >
                {playerClock(shownMs)}
              </Text>
              <Text
                testID="player-remaining"
                style={[type.meta, { color: colors.ink, fontFamily: mono }]}
              >
                {remainingLabel(shownMs, durationMs)}
              </Text>
            </View>
          </View>
        </View>
      ) : (
        <Text style={[type.body, { color: colors.inkMuted }]}>This recording has no audio.</Text>
      )}

      <BottomSheet open={menuOpen} onClose={() => setMenuOpen(false)}>
        <View testID="shared-recording-menu">
          {summaryText !== null && (
            <SheetRow icon="copy" label="Copy summary" onPress={() => runMenu(copySummary)} />
          )}
          {summaryText !== null && (
            <SheetRow icon="share" label="Share summary" onPress={() => runMenu(shareSummary)} />
          )}
          {segments.length > 0 && (
            <SheetRow
              icon="share"
              label="Share transcript"
              onPress={() => runMenu(shareTranscript)}
            />
          )}
        </View>
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: space.edge, paddingTop: space.s, gap: space.m },
  center: { alignItems: 'center', justifyContent: 'center' },
  message: { textAlign: 'center' },
  body: { flex: 1 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  metaText: { flex: 1 },
  // flexShrink 0, as StatePill: the avatar and the pill keep their size and the owner line gives way (SCR-1204).
  avatar: {
    flexShrink: 0,
    width: 24,
    height: 24,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: {
    flexShrink: 0,
    borderRadius: radius.pill,
    paddingHorizontal: space.s,
    paddingVertical: space.xs,
  },
  player: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    borderTopWidth: 1,
    marginHorizontal: -space.edge,
    paddingHorizontal: space.edge,
  },
  playButton: {
    width: 40,
    height: 40,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrub: { flex: 1 },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
  segment: {
    flexDirection: 'row',
    gap: space.m,
    paddingVertical: space.s,
    paddingHorizontal: space.s,
    borderRadius: radius.control,
  },
  time: { marginTop: 3 }, // centres the 16 dp time on the first 22 dp transcript line (p13 mock-up)
  text: { flex: 1 },
});
