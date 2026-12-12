import { StyleSheet, Text, View } from 'react-native';
import type { ModelChoice } from '../../../../setup/bestModel';
import { chromeText, fonts, Icon, space, Tappable, type, useTheme } from '../../../../theme';
import { Pill } from './ModelPill';

export function pillFor(choice: ModelChoice): { text: string; tone: 'ok' | 'info' } | null {
  if (choice.badge === 'best') return { text: 'Best fit', tone: 'ok' };
  if (choice.badge === 'suggested') {
    return {
      text: choice.suggestedFor ? `Suggested for ${choice.suggestedFor}` : 'Suggested',
      tone: 'info',
    };
  }
  return null;
}

// "Knows Thai" reads on after "On this phone ·" as "knows Thai"; a line that starts with a language name ("Thai only")
// keeps its capital.
export const lowerFirst = (text: string) =>
  /^(Knows|Covers|Doesn't) /.test(text) ? text.charAt(0).toLowerCase() + text.slice(1) : text;

// One radio row of the model list (M2-M4 and the M6 sheet): name and pill, size, what it covers, and its warning on a
// line of its own. A model the default language rules out is greyed and can't be picked.
export function ModelChoiceRow({
  choice,
  selected,
  first,
  state,
  stateWidest,
  onPress,
}: {
  choice: ModelChoice;
  selected: boolean;
  first: boolean;
  // The sheet leads the line with the download state ("On this phone"); the wizard leaves it out.
  state?: string;
  // The longest text `state` can be: the line keeps the lines it needs for it, so the row stays as high in every state.
  stateWidest?: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const { model, disabled, warning } = choice;
  const pill = pillFor(choice);
  const line = state ? `${state} · ${lowerFirst(choice.covers)}` : choice.covers;
  const widest = stateWidest ? `${stateWidest} · ${lowerFirst(choice.covers)}` : null;
  return (
    <Tappable
      shape="row"
      accessibilityRole="radio"
      accessibilityLabel={model.name}
      accessibilityState={{ selected, disabled }}
      haptic="selection"
      disabled={disabled}
      onPress={onPress}
      style={[styles.row, first ? null : { borderTopWidth: 1, borderColor: colors.edge }]}
    >
      <View style={[styles.radio, { borderColor: selected ? colors.signal : colors.edge }]}>
        {selected ? <View style={[styles.dot, { backgroundColor: colors.signal }]} /> : null}
      </View>
      <View style={styles.text}>
        <View style={styles.nameLine}>
          <Text {...chromeText} style={[type.body, { color: colors.ink, fontFamily: fonts.bold }]}>
            {model.name}
          </Text>
          {pill ? <Pill {...pill} /> : null}
        </View>
        {widest ? (
          <View>
            <Text
              style={[type.small, styles.sizer, { color: colors.inkMuted }]}
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
            >
              {widest}
            </Text>
            <Text style={[type.small, styles.shown, { color: colors.inkMuted }]}>{line}</Text>
          </View>
        ) : (
          <Text style={[type.small, { color: colors.inkMuted }]}>{line}</Text>
        )}
        {warning ? (
          <View style={styles.warning}>
            <Icon name="warning" color={colors.wait} size={16} />
            <Text style={[type.small, styles.warningText, { color: colors.wait }]}>{warning}</Text>
          </View>
        ) : null}
      </View>
      <Text style={[type.small, { color: colors.inkMuted }]}>{model.sizeLabel}</Text>
    </Tappable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
    paddingVertical: space.s,
  },
  radio: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
  text: { flex: 1 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: space.s, flexWrap: 'wrap' },
  sizer: { opacity: 0 },
  shown: { position: 'absolute', left: 0, right: 0, top: 0 },
  warning: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  warningText: { flex: 1 },
});
