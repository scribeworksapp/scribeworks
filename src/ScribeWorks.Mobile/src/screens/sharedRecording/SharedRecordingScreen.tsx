import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useRef, useState } from 'react';
import { FlatList, PanResponder, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { clockLabel } from '../../core/format/clockLabel';
import type { Segment } from '../../core/recordings/types';
import { ApiFailure, type ServerRecordingPage } from '../../core/upload/RecordingsApi';
import { refreshMe } from '../../session/refreshMe';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../theme';
import {
  activeSegmentIndex,
  remainingLabel,
  seekFraction,
  transcriptText,
} from '../recording/segmentLogic';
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

  return (
    <View style={root} testID={screenTestIds.sharedRecording}>
      <Text style={[styles.title, { color: colors.ink }]} numberOfLines={2}>
        {rec.title}
      </Text>
      <View style={styles.metaRow}>
        <Text testID="shared-owner" style={[styles.meta, { color: colors.ink }]}>
          {rec.ownerName}
        </Text>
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

      {segments.length > 0 && (
        <Pressable
          accessibilityRole="button"
          onPress={() => void Share.share({ message: transcriptText(rec.title, segments) })}
          style={styles.action}
        >
          <Text style={{ color: colors.signalText, fontFamily: fonts.bold }}>Share transcript</Text>
        </Pressable>
      )}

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
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, paddingHorizontal: 20, paddingTop: 8, gap: 14 },
  center: { alignItems: 'center', justifyContent: 'center' },
  message: { fontSize: 18, lineHeight: 26, fontFamily: fonts.regular, textAlign: 'center' },
  action: { paddingVertical: 10, alignSelf: 'flex-start' },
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
