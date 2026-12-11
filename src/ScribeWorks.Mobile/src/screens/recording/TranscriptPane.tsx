/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { FlatList, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { clockLabel } from '../../core/format/clockLabel';
import { fonts, useTheme } from '../../theme';
import { textParts } from './cleanup/cleanSegments';
import type { RecordingPage } from './recordingPage';
import { SpeakersTranscript } from './speakers/SpeakersTranscript';

// The Transcript tab's lines: the server's speakers view when it is done, else the plain list.
export function TranscriptPane({ page }: { page: RecordingPage }) {
  const { colors } = useTheme();
  const { speakersRecording, playingIndex } = page;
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
          accessibilityState={{ selected: item.index === playingIndex }}
          onPress={() => page.seekToMs(item.startMs)}
          onLongPress={() =>
            page.openLineActions({ index: item.index, startMs: item.startMs, text: item.text })
          }
          style={[
            styles.segment,
            item.paragraphStart && index > 0 && styles.paragraph,
            item.index === playingIndex && { backgroundColor: colors.signalSoft },
          ]}
        >
          <Text
            style={[
              styles.time,
              item.index === playingIndex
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
  );
}

const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });

const styles = StyleSheet.create({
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
