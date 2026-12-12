import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { languageName } from '../../core/languages/languages';
import type { ModelInfo } from '../../core/transcribe/ModelStore';
import {
  chromeText,
  fonts,
  Icon,
  radius,
  size,
  space,
  Tappable,
  type,
  useTheme,
} from '../../theme';

// Up to this many chips wrap onto a second line (R4); more scroll sideways in one row.
const wrapLimit = 8;

export type LanguageChipsProps = {
  codes: readonly string[];
  on: readonly string[];
  model: Pick<ModelInfo, 'name' | 'languages'>;
  onToggle: (code: string) => void;
  align?: 'center' | 'start';
  testID?: string;
};

// The language chips of the Record screen (R1 to R4, M9, M10). On is a filled chip with a tick, off is outlined. A
// language the model doesn't know is dashed and can't be pressed; a one-language model shows one dashed chip.
export function LanguageChips({
  codes,
  on,
  model,
  onToggle,
  align = 'center',
  testID,
}: LanguageChipsProps) {
  const { colors } = useTheme();
  const only = model.languages.length === 1 ? model.languages[0] : null;
  const justify = align === 'center' ? 'center' : 'flex-start';

  const dashed = (key: string, label: string, access: string) => (
    <View
      key={key}
      accessible
      accessibilityLabel={access}
      style={[styles.chip, styles.dashed, { borderColor: colors.edgeStrong }]}
    >
      <Text {...chromeText} numberOfLines={1} style={[styles.label, { color: colors.inkFaint }]}>
        {label}
      </Text>
    </View>
  );

  const rows: React.ReactNode[] = [];
  if (only !== null) {
    rows.push(
      dashed(
        'only',
        `${languageName(only)} · ${model.name}`,
        `${languageName(only)}, ${model.name}`,
      ),
    );
  } else {
    if (codes.length === 0) return null;
    const scrolls = codes.length > wrapLimit;
    const ordered = scrolls
      ? [...codes.filter((c) => on.includes(c)), ...codes.filter((c) => !on.includes(c))]
      : codes;
    for (const code of ordered) {
      const name = languageName(code);
      if (!model.languages.includes(code)) {
        rows.push(dashed(code, name, name));
        continue;
      }
      const checked = on.includes(code);
      rows.push(
        <Tappable
          key={code}
          testID={testID ? `${testID}-${code}` : undefined}
          accessibilityRole="checkbox"
          accessibilityLabel={name}
          accessibilityState={{ checked }}
          haptic="selection"
          onPress={() => onToggle(code)}
          style={[
            styles.chip,
            {
              backgroundColor: checked ? colors.ink : colors.panel,
              borderColor: checked ? colors.ink : colors.edgeStrong,
            },
          ]}
        >
          {checked ? <Icon name="check" color={colors.ground} size={16} /> : null}
          <Text
            {...chromeText}
            numberOfLines={1}
            style={[styles.label, { color: checked ? colors.ground : colors.inkMuted }]}
          >
            {name}
          </Text>
        </Tappable>,
      );
    }
    if (scrolls) {
      return (
        <ScrollView
          testID={testID}
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.scroll}
        >
          {rows}
        </ScrollView>
      );
    }
  }
  return (
    <View testID={testID} style={[styles.wrap, { justifyContent: justify }]}>
      {rows}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s },
  scroll: { flexDirection: 'row', gap: space.s, paddingHorizontal: space.edge },
  chip: {
    height: size.chip,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth * 2,
    paddingHorizontal: space.m,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.xs,
  },
  dashed: { borderStyle: 'dashed' },
  label: { ...type.small, fontFamily: fonts.bold },
});
