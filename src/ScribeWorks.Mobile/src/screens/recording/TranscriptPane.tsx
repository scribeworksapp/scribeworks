import { useRef } from 'react';
import { FlatList, StyleSheet, Text, View } from 'react-native';
import { chromeText, FadeInRise, mono, space, Tappable, type, useTheme } from '../../theme';
import { textParts } from './cleanup/cleanSegments';
import type { RecordingPage } from './recordingPage';
import { SpeakersTranscript } from './speakers/SpeakersTranscript';
import { transcriptTime } from './transcriptTime';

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
  const arriving = (startMs: number) => arrived.current.has(startMs);
  if (page.speakersState === 'done' && speakersRecording) {
    return (
      <SpeakersTranscript
        view={speakersRecording}
        playheadMs={page.playedMs}
        playingIndex={page.playingSpeakerLine}
        onSeek={page.seekToMs}
        onName={page.setNamingId}
        onLineLongPress={page.openLineActions}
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
      renderItem={({ item, index }) => {
        const playing = item.index === playingIndex;
        const time = transcriptTime(item.startMs, longestMs);
        const line = (
          <Tappable
            testID={`segment-${index}`}
            accessibilityRole="button"
            accessibilityState={{ selected: playing }}
            haptic="selection"
            onPress={() => page.seekToMs(item.startMs)}
            onLongPress={() =>
              page.openLineActions({ index: item.index, startMs: item.startMs, text: item.text })
            }
            style={[
              styles.segment,
              item.paragraphStart && index > 0 && styles.paragraph,
              playing && { backgroundColor: colors.signalSoft },
            ]}
          >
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
            </Text>
          </Tappable>
        );
        return arriving(item.startMs) ? (
          <FadeInRise testID={`transcript-line-${item.index}`}>{line}</FadeInRise>
        ) : (
          <View testID={`transcript-line-${item.index}`}>{line}</View>
        );
      }}
    />
  );
}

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
