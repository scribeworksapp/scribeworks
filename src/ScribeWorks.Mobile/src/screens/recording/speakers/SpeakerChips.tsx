import type { FC } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { SpeakerRow } from '../../../core/speakers/SpeakersApi';
import { chromeText, fonts, radius, size, space, Tappable, type, useTheme } from '../../../theme';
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
        <Tappable
          key={row.id}
          testID={`speaker-chip-${row.id}`}
          accessibilityRole="button"
          accessibilityLabel={`${row.label}, ${row.sharePct}% of the talking`}
          haptic="selection"
          onPress={() => onPick(row.id)}
          style={[styles.chip, { borderColor: colors.edge, backgroundColor: colors.panel }]}
        >
          <SpeakerAvatar row={row} size={wrap ? 20 : 22} />
          {row.name ? (
            <>
              <Text
                {...chromeText}
                style={[type.small, { color: colors.ink, fontFamily: fonts.bold }]}
              >
                {chipName(row)}
              </Text>
              <Text
                {...chromeText}
                style={[type.meta, { color: colors.inkMuted, fontFamily: fonts.bold }]}
              >
                {row.sharePct}%
              </Text>
            </>
          ) : (
            // Not named yet: the label alone, in italics, with no share.
            <Text
              {...chromeText}
              style={[
                type.small,
                { color: colors.ink, fontFamily: fonts.bold, fontStyle: 'italic' },
              ]}
            >
              {chipName(row)}
            </Text>
          )}
        </Tappable>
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
  row: { gap: space.s, paddingVertical: space.s },
  wrapRow: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  chip: {
    height: size.chip,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    borderWidth: 1,
    borderRadius: radius.pill,
    paddingHorizontal: space.s,
  },
});
