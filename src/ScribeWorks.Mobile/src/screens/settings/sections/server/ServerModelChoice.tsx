import { StyleSheet, Text, View } from 'react-native';
import { chromeText, fonts, space, Tappable, type, useTheme } from '../../../../theme';
import { Pill } from '../models/ModelPill';
import type { PickerRow } from './serverPicker';

// One radio row of the server's model list: the name with its badges, and what the server says about the model.
export function ServerModelChoice({
  row,
  first,
  selected,
  onPress,
}: {
  row: PickerRow;
  first: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const { model, badges, detail, disabled } = row;
  return (
    <Tappable
      shape="row"
      accessibilityRole="radio"
      accessibilityLabel={model.name}
      accessibilityHint={[...badges.map((badge) => badge.text), detail].join(' · ')}
      accessibilityState={{ selected, disabled }}
      haptic="selection"
      disabled={disabled}
      onPress={onPress}
      style={[
        styles.row,
        first ? null : { borderTopWidth: 1, borderColor: colors.edge },
        selected ? { backgroundColor: colors.ground } : null,
      ]}
    >
      <View style={[styles.radio, { borderColor: selected ? colors.signal : colors.edge }]}>
        {selected ? <View style={[styles.dot, { backgroundColor: colors.signal }]} /> : null}
      </View>
      <View style={styles.text}>
        <View style={styles.nameLine}>
          <Text {...chromeText} style={[type.body, { color: colors.ink, fontFamily: fonts.bold }]}>
            {model.name}
          </Text>
          {badges.map((badge) => (
            <Pill key={badge.text} {...badge} />
          ))}
        </View>
        <Text style={[type.small, { color: colors.inkMuted }]}>{detail}</Text>
      </View>
    </Tappable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: 72,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.edge,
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
});
