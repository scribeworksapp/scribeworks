import type { FC } from 'react';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import { FlatList, type ListRenderItem } from 'react-native';
import type { RecordingSpeakers } from '../../../core/speakers/SpeakersApi';
import type { TranscriptRow } from '../cleanup/cleanSegments';
import type { TranscriptLine } from '../cleanup/LineActions';
import { SpeakerChips } from './SpeakerChips';
import { SpeakerTurn } from './SpeakerTurns';
import { buildTurns, nextTurnOf, type Turn } from './turns';

export interface SpeakersTranscriptProps {
  view: RecordingSpeakers;
  playheadMs: number;
  // Position of the line being played in view.segments, or -1.
  playingIndex: number;
  onSeek(ms: number): void;
  onName(speakerId: string): void;
  // A long press on a line opens its actions (P12).
  onLineLongPress?(line: TranscriptLine): void;
  // The clean line for each segment index, when the Clean version is on show. Keep it the same object between renders
  // so a player report does not redraw every turn.
  cleanLines?: ReadonlyMap<number, TranscriptRow>;
}

// A read-only viewer leaves onName out, and names are plain text. SpeakersTranscriptProps keeps onName required, so
// the owner's screen and its test fakes are typed as before; this wider type is what the component accepts.
export type ReadOnlySpeakersTranscriptProps = Omit<SpeakersTranscriptProps, 'onName'> & {
  onName?: SpeakersTranscriptProps['onName'];
};

export const SpeakersTranscript: FC<ReadOnlySpeakersTranscriptProps> = ({
  view,
  playheadMs,
  playingIndex,
  onSeek,
  onName,
  onLineLongPress,
  cleanLines,
}) => {
  const list = useRef<FlatList<Turn>>(null);
  const retry = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(retry.current), []);
  const turns = useMemo(() => buildTurns(view.segments), [view.segments]);
  // D5: one time column for the whole list, sized to its longest time.
  const longestMs = useMemo(
    () => view.segments.reduce((m, l) => Math.max(m, l.startMs), 0),
    [view.segments],
  );
  const rows = view.speakers.rows;
  // The lines carry the server's segment index, which is not their position once a line has been split.
  const playingSegmentIndex = view.segments[playingIndex]?.index ?? -1;

  // The playhead and the callbacks change on every player report; the turns read the latest through this ref, so
  // renderItem only changes when the playing line does, and only the turn holding that line re-renders.
  const latest = useRef({ playheadMs, onSeek, onName, onLineLongPress });
  latest.current = { playheadMs, onSeek, onName, onLineLongPress };
  const seek = useCallback((ms: number) => latest.current.onSeek(ms), []);
  const name = useCallback((speakerId: string) => latest.current.onName?.(speakerId), []);
  const longPress = useCallback(
    (line: TranscriptLine) => latest.current.onLineLongPress?.(line),
    [],
  );
  const canName = onName !== undefined;
  const canLongPress = onLineLongPress !== undefined;
  const renderItem = useCallback<ListRenderItem<Turn>>(
    ({ item }) => (
      <SpeakerTurn
        turn={item}
        row={rows.find((r) => r.id === item.speakerId)}
        playingIndex={
          item.lines.some((l) => l.index === playingSegmentIndex) ? playingSegmentIndex : -1
        }
        longestMs={longestMs}
        cleanLines={cleanLines}
        onSeek={seek}
        onName={canName ? name : undefined}
        onLineLongPress={canLongPress ? longPress : undefined}
      />
    ),
    [
      rows,
      playingSegmentIndex,
      longestMs,
      seek,
      name,
      longPress,
      canName,
      canLongPress,
      cleanLines,
    ],
  );

  const jumpTo = (speakerId: string) => {
    const index = nextTurnOf(turns, speakerId, latest.current.playheadMs);
    if (index >= 0) list.current?.scrollToIndex({ index, animated: true });
  };

  return (
    <FlatList
      ref={list}
      testID="speakers-transcript"
      data={turns}
      keyExtractor={(t) => String(t.startMs)}
      extraData={playingSegmentIndex}
      onScrollToIndexFailed={(info) => {
        // Turns vary in height: go near it first, then to it.
        list.current?.scrollToOffset({ offset: info.averageItemLength * info.index });
        clearTimeout(retry.current);
        retry.current = setTimeout(() => list.current?.scrollToIndex({ index: info.index }), 100);
      }}
      ListHeaderComponent={<SpeakerChips rows={rows} onPick={jumpTo} />}
      renderItem={renderItem}
    />
  );
};
