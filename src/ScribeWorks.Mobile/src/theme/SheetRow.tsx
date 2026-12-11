import { useState, type ReactNode } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon, type IconName } from './TabIcon';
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
  const [pressed, setPressed] = useState(false);
  const ink = danger ? colors.danger : colors.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ busy: !!busy }}
      onPress={() => {
        if (!busy) onPress();
      }}
      onPressIn={() => setPressed(true)}
      onPressOut={() => setPressed(false)}
      android_ripple={{ color: colors.edge }}
      style={[
        styles.row,
        detail ? styles.rowWithDetail : null,
        pressed && Platform.OS === 'ios' ? { backgroundColor: colors.ground } : null,
      ]}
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
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: size.listRow1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.edge,
    gap: space.m,
  },
  rowWithDetail: { minHeight: size.listRow2 },
  iconColumn: { width: 24, alignItems: 'center' },
  text: { flex: 1 },
});
