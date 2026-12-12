import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { chromeText, size, space, type } from './tokens';
import { useTheme } from './useTheme';

// The large title at the top of a tab root, 56 high, with room for a control on the right.
export function ScreenHeading({ title, right }: { title: string; right?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <View style={styles.row}>
      <Text
        {...chromeText}
        accessibilityRole="header"
        numberOfLines={1}
        style={[type.screen, styles.title, { color: colors.ink }]}
      >
        {title}
      </Text>
      {right}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    height: size.navBarTabRoot,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.edge,
    gap: space.m,
  },
  title: { flex: 1 },
});
