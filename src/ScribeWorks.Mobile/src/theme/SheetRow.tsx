import type { ReactNode } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from './TabIcon';
import { Tappable } from './Tappable';
import { chromeText, size, space, type } from './tokens';
import { useTheme } from './useTheme';

export type SheetRowProps = {
  icon?: IconName;
  label: string;
  detail?: string;
  onPress(): void;
  danger?: boolean;
  right?: ReactNode;
  // A slow action is running: the row shows a spinner and ignores presses.
  busy?: boolean;
};

// A row of a menu sheet (S1): a 24 dp icon, the label and an optional one-line detail. 48 dp high, 58 with a detail.
export function SheetRow({ icon, label, detail, onPress, danger, right, busy }: SheetRowProps) {
  const { colors } = useTheme();
  const ink = danger ? colors.danger : colors.ink;
  return (
    <Tappable
      shape="row"
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={detail}
      busy={busy}
      onPress={onPress}
      style={[styles.row, detail ? styles.rowWithDetail : null]}
      pressedStyle={{ backgroundColor: colors.edge }}
    >
      <View style={styles.iconColumn}>
        {icon ? <Icon name={icon} color={ink} size={24} /> : null}
      </View>
      <View style={styles.text}>
        <Text numberOfLines={1} {...chromeText} style={[type.body, { color: ink }]}>
          {label}
        </Text>
        {detail ? (
          <Text numberOfLines={1} {...chromeText} style={[type.small, { color: colors.inkMuted }]}>
            {detail}
          </Text>
        ) : null}
      </View>
      {busy ? <ActivityIndicator color={colors.inkMuted} /> : right}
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
  iconColumn: { width: 24, alignItems: 'center' },
  text: { flex: 1 },
});
