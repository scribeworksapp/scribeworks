import type { FC } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fonts, Icon, space, Tappable, type, useTheme } from '../../theme';

export interface TickRowProps {
  label: string;
  detail?: string | null;
  ticked: boolean;
  onToggle(): void;
}

// A box to tick with its words beside it, for the sheets of shared matching.
export const TickRow: FC<TickRowProps> = ({ label, detail, ticked, onToggle }) => {
  const { colors } = useTheme();
  return (
    <Tappable
      shape="row"
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityState={{ checked: ticked }}
      style={styles.row}
      onPress={onToggle}
      haptic="selection"
    >
      <View
        style={[
          styles.box,
          {
            borderColor: ticked ? colors.ink : colors.edgeStrong,
            backgroundColor: ticked ? colors.ink : 'transparent',
          },
        ]}
      >
        {ticked ? <Icon name="check" color={colors.ground} size={16} /> : null}
      </View>
      <View style={styles.text}>
        <Text style={[type.body, { color: colors.ink, fontFamily: fonts.regular }]}>{label}</Text>
        {detail ? <Text style={[type.small, { color: colors.inkMuted }]}>{detail}</Text> : null}
      </View>
    </Tappable>
  );
};

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.m, minHeight: 48 },
  box: {
    width: 24,
    height: 24,
    borderRadius: 6,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  text: { flex: 1, gap: space.xs },
});
