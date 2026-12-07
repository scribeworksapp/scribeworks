import type { FC } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import type { SpeakerRow } from '../../../core/speakers/SpeakersApi';
import { fonts, useTheme } from '../../../theme';
import { SpeakerAvatar } from './SpeakerAvatar';

export interface SpeakerChipsProps {
  rows: SpeakerRow[];
  onPick(speakerId: string): void;
}

// Named speakers first, in their order, then the unnamed ones (the mock-up's P10 puts "Speaker 4" last).
export function chipOrder(rows: SpeakerRow[]): SpeakerRow[] {
  return [...rows.filter((r) => r.name), ...rows.filter((r) => !r.name)];
}

// First name, or "Speaker N" when unnamed.
export function chipName(row: SpeakerRow): string {
  return row.name ? row.name.split(/\s+/)[0] : `Speaker ${row.number}`;
}

export const SpeakerChips: FC<SpeakerChipsProps> = ({ rows, onPick }) => {
  const { colors } = useTheme();
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {chipOrder(rows).map((row) => (
        <Pressable
          key={row.id}
          testID={`speaker-chip-${row.id}`}
          accessibilityRole="button"
          accessibilityLabel={`${row.label}, ${row.sharePct}% of the talking`}
          onPress={() => onPick(row.id)}
          style={[styles.chip, { borderColor: colors.edge, backgroundColor: colors.panel }]}
        >
          <SpeakerAvatar row={row} size={24} />
          {row.name ? (
            <>
              <Text style={{ color: colors.ink, fontFamily: fonts.bold, fontSize: 16 }}>
                {chipName(row)}
              </Text>
              <Text style={{ color: colors.inkMuted, fontFamily: fonts.bold, fontSize: 14 }}>
                {row.sharePct}%
              </Text>
            </>
          ) : (
            // Not named yet: the label alone, in italics, with no share.
            <Text
              style={{
                color: colors.ink,
                fontFamily: fonts.bold,
                fontSize: 16,
                fontStyle: 'italic',
              }}
            >
              {chipName(row)}
            </Text>
          )}
        </Pressable>
      ))}
    </ScrollView>
  );
};

const styles = StyleSheet.create({
  row: { gap: 8, paddingBottom: 10 },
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
