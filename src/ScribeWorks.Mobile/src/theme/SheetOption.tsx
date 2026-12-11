import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useHaptics } from './haptics';
import { Icon } from './TabIcon';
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
  const haptics = useHaptics();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={() => {
        haptics.play('selection');
        onPress();
      }}
      android_ripple={{ color: colors.edge }}
      style={[styles.row, selected ? { backgroundColor: colors.ground } : null]}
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
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: size.listRow2,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.edge,
    gap: space.m,
  },
  tickColumn: { width: 24, alignItems: 'center' },
  text: { flex: 1 },
});
