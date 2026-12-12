import { memo, type ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { SpeakerRow } from '../../../core/speakers/SpeakersApi';
import { chromeText, fonts, mono, space, Tappable, type, useTheme } from '../../../theme';
import { textParts, type TranscriptRow } from '../cleanup/cleanSegments';
import type { TranscriptLine } from '../cleanup/LineActions';
import { tagName } from '../languages/languageSummary';
import { LineTag } from '../languages/LineTag';
import { PlayingHighlight } from '../PlayingHighlight';
import { transcriptTime } from '../transcriptTime';
import type { Turn } from './turns';

export interface SpeakerTurnProps {
  turn: Turn;
  row: SpeakerRow | undefined;
  playingIndex: number;
  onSeek(ms: number): void;
  // Left out, names are plain text (a read-only viewer).
  onName?(speakerId: string): void;
  // A long press on a line opens its actions (P12). Left out, lines have no long press.
  onLineLongPress?(line: TranscriptLine): void;
  // Drawn after the name, e.g. the You mark.
  badge?: ReactNode;
  // The start of the last line of the recording, which sets the time column's width. Left out, this turn's own.
  longestMs?: number;
  // The clean line for a segment index. A line with no entry shows its raw text.
  cleanLines?: ReadonlyMap<number, TranscriptRow>;
}

// One turn: its lines, each with a muted time, and the speaker's tinted name starting the first one (D2). Memoised, so
// a player report re-renders only the turn whose playing line changed.
export const SpeakerTurn = memo(function SpeakerTurn({
  turn,
  row,
  playingIndex,
  onSeek,
  onName,
  onLineLongPress,
  badge,
  longestMs,
  cleanLines,
}: SpeakerTurnProps) {
  const { colors } = useTheme();
  const longest = longestMs ?? turn.lines.reduce((m, l) => Math.max(m, l.startMs), 0);
  const tint = row ? (colors.speakerTints[row.tint] ?? colors.speakerTints[0]) : undefined;
  return (
    <View style={styles.turn}>
      {turn.lines.map((line, at) => {
        const playing = line.index === playingIndex;
        const clean = cleanLines?.get(line.index);
        const text = clean?.text ?? line.text;
        const time = transcriptTime(line.startMs, longest);
        return (
          <View key={line.index} testID={`transcript-line-${line.index}`}>
            <Tappable
              testID={`speaker-line-${line.index}`}
              accessibilityRole="button"
              accessibilityLabel={
                line.languageTag
                  ? `${time.label}, ${text}, ${tagName(line.languageTag)}`
                  : undefined
              }
              accessibilityState={{ selected: playing }}
              haptic="selection"
              onPress={() => onSeek(line.startMs)}
              onLongPress={
                onLineLongPress
                  ? () => onLineLongPress({ index: line.index, startMs: line.startMs, text })
                  : undefined
              }
              style={[styles.line, clean?.paragraphStart && at > 0 && styles.paragraph]}
            >
              <PlayingHighlight on={playing} />
              <Text
                {...chromeText}
                style={[
                  styles.time,
                  { width: time.width },
                  { color: playing ? colors.signalText : colors.inkMuted },
                ]}
              >
                {time.label}
              </Text>
              <Text style={[styles.text, { color: colors.ink }]}>
                {at === 0 && turn.showHeader && row && tint ? (
                  <>
                    <Text
                      testID={`speaker-name-${row.id}`}
                      accessibilityRole={onName ? 'button' : undefined}
                      accessibilityLabel={onName ? `Name ${row.label}` : row.label}
                      onPress={onName ? () => onName(row.id) : undefined}
                      style={[
                        styles.name,
                        row.name
                          ? { color: tint.fg, fontFamily: fonts.bold }
                          : { color: colors.inkMuted, fontStyle: 'italic', ...styles.unnamed },
                      ]}
                    >
                      {row.label}
                      {badge}
                    </Text>{' '}
                  </>
                ) : null}
                <Text>
                  {textParts(text, clean?.fixes ?? []).map((part, i) =>
                    part.fix ? (
                      <Text key={i} style={styles.fix}>
                        {part.text}
                      </Text>
                    ) : (
                      part.text
                    ),
                  )}
                </Text>
                <LineTag tag={line.languageTag} />
              </Text>
            </Tappable>
          </View>
        );
      })}
    </View>
  );
});

const styles = StyleSheet.create({
  turn: { marginTop: space.s },
  line: {
    flexDirection: 'row',
    gap: space.m,
    paddingVertical: space.xs,
    paddingHorizontal: space.s,
  },
  paragraph: { marginTop: space.m },
  fix: { textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
  time: { ...type.small, lineHeight: type.transcript.lineHeight, fontFamily: mono },
  text: { ...type.transcript, flex: 1 },
  name: { ...type.body, lineHeight: type.transcript.lineHeight },
  // Unnamed: the dotted underline says it can be named.
  unnamed: { textDecorationLine: 'underline', textDecorationStyle: 'dotted' },
});
