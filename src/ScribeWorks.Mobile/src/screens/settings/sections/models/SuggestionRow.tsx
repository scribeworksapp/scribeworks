import { StyleSheet, Text, View } from 'react-native';
import type { ModelChoice } from '../../../../setup/bestModel';
import { chromeText, fonts, Icon, space, Tappable, type, useTheme } from '../../../../theme';

function title(choice: ModelChoice): string {
  if (choice.badge === 'best') return `Best fit: ${choice.model.name}`;
  if (choice.suggestedFor) return `Suggested for ${choice.suggestedFor}: ${choice.model.name}`;
  return `Suggested: ${choice.model.name}`;
}

// M5: under the model row when another model fits the languages better. "See" opens the sheet; nothing is switched.
export function SuggestionRow({ choice, onSee }: { choice: ModelChoice; onSee: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.row, { backgroundColor: colors.infoSoft, borderColor: colors.edge }]}>
      <View style={styles.text}>
        <View style={styles.titleLine}>
          <Icon name="sparkles" color={colors.ink} size={18} />
          <Text
            {...chromeText}
            style={[type.body, styles.title, { color: colors.ink, fontFamily: fonts.bold }]}
          >
            {title(choice)}
          </Text>
        </View>
        <Text style={[type.small, { color: colors.inkMuted }]}>
          {`${choice.model.sizeLabel} · ${choice.warning ?? choice.covers}`}
        </Text>
      </View>
      <Tappable
        accessibilityRole="button"
        accessibilityLabel="See"
        haptic="selection"
        onPress={onSee}
      >
        <Text
          {...chromeText}
          style={[type.body, { color: colors.signalText, fontFamily: fonts.bold }, styles.see]}
        >
          See
        </Text>
      </Tappable>
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    borderTopWidth: 1,
  },
  text: { flex: 1 },
  titleLine: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s },
  title: { flex: 1 },
  see: { paddingVertical: space.s },
});
