/* eslint-disable scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { StyleSheet, Text, View } from 'react-native';
import type { SpeakerRow } from '../../core/speakers/SpeakersApi';
import { Icon } from '../../theme/TabIcon';
import { fonts } from '../../theme/tokens';
import { useTheme } from '../../theme/useTheme';

// SCR-861 P3's dashed chip on the owner's speaker: a phone icon, then "You". Only a suggestion (V6): the phone never
// says Matched.
export function YouMark({ row }: { row: SpeakerRow }) {
  const { colors } = useTheme();
  if (row.match !== 'suggested') return null;
  return (
    <View
      testID="you-mark"
      accessible
      accessibilityLabel="You, from your voice profile on this phone"
      style={[styles.chip, { borderColor: colors.inkFaint }]}
    >
      <Icon name="phone" size={12} color={colors.inkMuted} />
      <Text style={[styles.text, { color: colors.inkMuted }]}>You</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderRadius: 999,
    paddingLeft: 5,
    paddingRight: 7,
  },
  text: { fontSize: 11, lineHeight: 18, fontFamily: fonts.semibold },
});
