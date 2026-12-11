/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import type { FC, ReactNode } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import type { SpeakerRow } from '../../../core/speakers/SpeakersApi';
import { fonts, useTheme } from '../../../theme';
import { SpeakerAvatar } from './SpeakerAvatar';
import type { TranscriptLine } from '../cleanup/LineActions';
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
  // Drawn after the name (and after "Name"), e.g. the You mark.
  badge?: ReactNode;
}

// One turn: the speaker's avatar and name, then their lines.
export const SpeakerTurn: FC<SpeakerTurnProps> = ({
  turn,
  row,
  playingIndex,
  onSeek,
  onName,
  onLineLongPress,
  badge,
}) => {
  const { colors } = useTheme();
  const Wrapper = onName ? Pressable : View;
  return (
    <View style={[styles.turn, { borderColor: colors.edge }]}>
      {turn.showHeader && row && (
        <Wrapper
          testID={`speaker-name-${row.id}`}
          {...(onName
            ? {
                accessibilityRole: 'button' as const,
                accessibilityLabel: `Name ${row.label}`,
                onPress: () => onName(row.id),
              }
            : { accessible: true, accessibilityLabel: row.label })}
          style={styles.header}
        >
          <SpeakerAvatar row={row} size={26} />
          <Text
            style={{
              color: row.name ? colors.ink : colors.inkMuted,
              fontFamily: row.name ? fonts.bold : fonts.regular,
              fontStyle: row.name ? 'normal' : 'italic',
              fontSize: 17,
            }}
          >
            {row.label}
          </Text>
          {!row.name && onName && (
            <Text style={{ color: colors.signalText, fontFamily: fonts.bold, fontSize: 15 }}>
              Name
            </Text>
          )}
          {badge}
        </Wrapper>
      )}
      {turn.lines.map((line) => (
        <Pressable
          key={line.index}
          testID={`speaker-line-${line.index}`}
          accessibilityRole="button"
          accessibilityState={{ selected: line.index === playingIndex }}
          onPress={() => onSeek(line.startMs)}
          onLongPress={
            onLineLongPress
              ? () => onLineLongPress({ index: line.index, startMs: line.startMs, text: line.text })
              : undefined
          }
          style={[
            styles.line,
            line.index === playingIndex && { backgroundColor: colors.signalSoft },
          ]}
        >
          <Text
            style={[
              styles.time,
              line.index === playingIndex
                ? { color: colors.signalText, fontWeight: '700' }
                : { color: colors.inkMuted },
            ]}
          >
            {line.timeLabel}
          </Text>
          <Text style={[styles.text, { color: colors.ink }]}>{line.text}</Text>
        </Pressable>
      ))}
    </View>
  );
};

const mono = Platform.select({ ios: 'Menlo', default: 'monospace' });

const styles = StyleSheet.create({
  turn: { paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16 },
  line: {
    flexDirection: 'row',
    gap: 16,
    paddingVertical: 8,
    paddingHorizontal: 16,
    borderRadius: 12,
  },
  time: { width: 76, fontSize: 15, lineHeight: 28, fontFamily: mono },
  text: { flex: 1, fontSize: 20, lineHeight: 28, fontFamily: fonts.regular },
});
