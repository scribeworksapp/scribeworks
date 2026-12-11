import { StyleSheet, Text, View } from 'react-native';
import { Icon } from './TabIcon';
import { Tappable } from './Tappable';
import { chromeText, fonts, size, space, type } from './tokens';
import { useTheme } from './useTheme';

export type SheetOptionProps = {
  label: string;
  detail?: string;
  selected: boolean;
  onPress(): void;
};

// One choice of a picker sheet (S2): a bold label, a one-line detail, and a tick with a tinted row when selected.
export function SheetOption({ label, detail, selected, onPress }: SheetOptionProps) {
  const { colors } = useTheme();
  return (
    <Tappable
      shape="row"
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      haptic="selection"
      onPress={onPress}
      style={[
        styles.row,
        detail ? styles.rowWithDetail : null,
        selected ? { backgroundColor: colors.ground } : null,
      ]}
      pressedStyle={{ backgroundColor: colors.edge }}
    >
      <View style={styles.tickColumn}>
        {selected ? <Icon name="check" color={colors.signalText} size={24} /> : null}
      </View>
      <View style={styles.text}>
        <Text
          numberOfLines={1}
          {...chromeText}
          style={[type.body, { color: colors.ink, fontFamily: fonts.bold }]}
        >
          {label}
        </Text>
        {detail ? (
          <Text numberOfLines={1} {...chromeText} style={[type.small, { color: colors.inkMuted }]}>
            {detail}
          </Text>
        ) : null}
      </View>
    </Tappable>
  );
}

const styles = StyleSheet.create({
  row: {
    height: size.listRow1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.edge,
    gap: space.m,
  },
  rowWithDetail: { height: size.listRow2 },
  tickColumn: { width: 24, alignItems: 'center' },
  text: { flex: 1 },
});
