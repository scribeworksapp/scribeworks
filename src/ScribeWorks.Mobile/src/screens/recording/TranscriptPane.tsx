import { memo, useCallback, useMemo, useRef } from 'react';
import { serverSpeakersShown } from '../../core/speakers/serverSpeakersShown';
import { FlatList, StyleSheet, Text, View, type ListRenderItem } from 'react-native';
import { chromeText, FadeInRise, mono, space, Tappable, type, useTheme } from '../../theme';
import { cleanLinesByIndex, textParts, type TranscriptRow } from './cleanup/cleanSegments';
import type { TranscriptLine } from './cleanup/LineActions';
import { PlayingHighlight } from './PlayingHighlight';
import { lineTags, tagName } from './languages/languageSummary';
import { LineTag } from './languages/LineTag';
import type { RecordingPage } from './recordingPage';
import { SpeakersTranscript } from './speakers/SpeakersTranscript';
import { transcriptTime } from './transcriptTime';
import { serverRunInput } from './recordingNoticeModel';

// The Transcript tab's lines: the server's speakers view when it is done, else the plain list.
export function TranscriptPane({ page }: { page: RecordingPage }) {
  const { colors } = useTheme();
  const { speakersRecording, playingIndex } = page;
  const longestMs = page.rows.reduce((longest, r) => Math.max(longest, r.startMs), 0);
  // Lines there when the pane mounts are not animated. A line that arrives while transcribing fades in, and keeps its
  // FadeInRise wrapper after transcribing ends, so the row is not remounted.
  const present = useRef<Set<number> | null>(null);
  if (present.current === null) present.current = new Set(page.rows.map((r) => r.startMs));
  const arrived = useRef(new Set<number>());
  if (page.rec.stage === 'transcribing') {
    for (const r of page.rows) if (!present.current.has(r.startMs)) arrived.current.add(r.startMs);
  }
  // The page and its callbacks are new on every player report; the lines read the latest through this ref, so the
  // list's renderItem only changes when the playing line does and only the two lines that change re-render.
  const latest = useRef(page);
  latest.current = page;
  const seek = useCallback((ms: number) => latest.current.seekToMs(ms), []);
  const openActions = useCallback(
    (line: TranscriptLine) => latest.current.openLineActions(line),
    [],
  );
  // The tag of each raw line, by its index; clean lines take the tag of the raw line they stand for.
  const tags = useMemo(() => lineTags(page.segments), [page.segments]);
  const cleanLines = useMemo(
    () => cleanLinesByIndex(page.cleanup.view, page.cleanup.version),
    [page.cleanup.view, page.cleanup.version],
  );
  const renderItem = useCallback<ListRenderItem<TranscriptRow>>(
    ({ item, index }) => (
      <PlainLine
        item={item}
        position={index}
        playing={item.index === playingIndex}
        longestMs={longestMs}
        arriving={arrived.current.has(item.startMs)}
        tag={tags[item.index] ?? null}
        onSeek={seek}
        onLongPress={openActions}
      />
    ),
    [playingIndex, longestMs, seek, openActions, tags],
  );
  // The server's lines are not here yet: the placeholders or the failure card stand in for the list.
  if (page.rows.length === 0 && serverRunInput(page.rec)) return null;
  if (
    speakersRecording &&
    serverSpeakersShown(page.speakersState, speakersRecording.speakers.rows.length)
  ) {
    return (
      <SpeakersTranscript
        view={speakersRecording}
        playheadMs={page.playedMs}
        playingIndex={page.playingSpeakerLine}
        onSeek={page.seekToMs}
        onName={page.setNamingId}
        onLineLongPress={page.openLineActions}
        cleanLines={cleanLines}
      />
    );
  }
  if (page.phonePanelShowing) return null;
  return (
    <FlatList
      ref={page.list}
      onScrollToIndexFailed={(info) =>
        page.list.current?.scrollToOffset({
          offset: info.averageItemLength * info.index,
          animated: false,
        })
      }
      data={page.rows}
      keyExtractor={(r) => String(r.startMs)}
      extraData={playingIndex}
      ListEmptyComponent={
        <Text style={[type.transcript, { color: colors.inkMuted }]}>
          No transcript on the phone yet.
        </Text>
      }
      renderItem={renderItem}
    />
  );
}

const PlainLine = memo(function PlainLine({
  item,
  position,
  playing,
  longestMs,
  arriving,
  tag,
  onSeek,
  onLongPress,
}: {
  item: TranscriptRow;
  position: number;
  playing: boolean;
  longestMs: number;
  arriving: boolean;
  tag: string | null;
  onSeek(ms: number): void;
  onLongPress(line: TranscriptLine): void;
}) {
  const { colors } = useTheme();
  const time = transcriptTime(item.startMs, longestMs);
  const line = (
    <Tappable
      testID={`segment-${position}`}
      accessibilityRole="button"
      accessibilityLabel={tag ? `${time.label}, ${item.text}, ${tagName(tag)}` : undefined}
      accessibilityState={{ selected: playing }}
      haptic="selection"
      onPress={() => onSeek(item.startMs)}
      onLongPress={() => onLongPress({ index: item.index, startMs: item.startMs, text: item.text })}
      style={[styles.segment, item.paragraphStart && position > 0 && styles.paragraph]}
    >
      <PlayingHighlight on={playing} />
      <Text
        {...chromeText}
        style={[
          styles.time,
          { width: time.width },
          playing ? { color: colors.signalText } : { color: colors.inkMuted },
        ]}
      >
        {time.label}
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
        <LineTag tag={tag} />
      </Text>
    </Tappable>
  );
  return arriving ? (
    <FadeInRise testID={`transcript-line-${item.index}`}>{line}</FadeInRise>
  ) : (
    <View testID={`transcript-line-${item.index}`}>{line}</View>
  );
});

const styles = StyleSheet.create({
  segment: {
    flexDirection: 'row',
    gap: space.m,
    paddingVertical: space.xs,
    paddingHorizontal: space.s,
  },
  paragraph: { marginTop: space.m },
  fix: { textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  time: { ...type.small, lineHeight: type.transcript.lineHeight, fontFamily: mono },
  text: { ...type.transcript, flex: 1 },
});
