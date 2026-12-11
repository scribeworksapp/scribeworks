/* eslint-disable scribeworks/no-raw-pressable -- SCR-1133: removed when this file is brought into line */
import type { FC } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { SpeakerRow } from '../../../core/speakers/SpeakersApi';
import { fonts, useTheme } from '../../../theme';
import { SpeakerAvatar } from './SpeakerAvatar';

export interface SpeakerChipsProps {
  rows: SpeakerRow[];
  onPick(speakerId: string): void;
  // Chips wrap onto more lines instead of scrolling sideways.
  wrap?: boolean;
}

// First name, or "Speaker N" when unnamed.
export function chipName(row: SpeakerRow): string {
  return row.name ? row.name.split(/\s+/)[0] : `Speaker ${row.number}`;
}

export const SpeakerChips: FC<SpeakerChipsProps> = ({ rows, onPick, wrap }) => {
  const { colors } = useTheme();
  const chips = (
    <>
      {rows.map((row) => (
        <Pressable
          key={row.id}
          testID={`speaker-chip-${row.id}`}
          accessibilityRole="button"
          accessibilityLabel={`${row.label}, ${row.sharePct}% of the talking`}
          onPress={() => onPick(row.id)}
          style={[styles.chip, { borderColor: colors.edge, backgroundColor: colors.panel }]}
        >
          <SpeakerAvatar row={row} size={wrap ? 20 : 24} />
          {row.name ? (
            <>
              <Text style={{ color: colors.ink, fontFamily: fonts.bold, fontSize: wrap ? 14 : 16 }}>
                {chipName(row)}
              </Text>
              <Text
                style={{ color: colors.inkMuted, fontFamily: fonts.bold, fontSize: wrap ? 12 : 14 }}
              >
                {row.sharePct}%
              </Text>
            </>
          ) : (
            // Not named yet: the label alone, in italics, with no share.
            <Text
              style={{
                color: colors.ink,
                fontFamily: fonts.bold,
                fontSize: wrap ? 14 : 16,
                fontStyle: 'italic',
              }}
            >
              {chipName(row)}
            </Text>
          )}
        </Pressable>
      ))}
    </>
  );
  if (wrap) return <View style={styles.wrapRow}>{chips}</View>;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {chips}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  row: { gap: 8, paddingBottom: 10 },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderRadius: 20,
    paddingVertical: 6,
    paddingHorizontal: 10,
  },
});
