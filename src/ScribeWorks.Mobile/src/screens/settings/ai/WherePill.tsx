import { StyleSheet, Text, View } from 'react-native';
import type { AiWhere } from '../../../core/ai/AiApi';
import { chromeText, radius, space, type, useTheme } from '../../../theme';

// The Local / Cloud pill beside a model: green for a model on the person's own network, amber for one that is not.
export function WherePill({ where }: { where: AiWhere }) {
  const { colors } = useTheme();
  const local = where === 'local';
  return (
    <View style={[styles.pill, { backgroundColor: local ? colors.okSoft : colors.waitSoft }]}>
      <Text {...chromeText} style={[type.caption, { color: local ? colors.ok : colors.wait }]}>
        {local ? 'Local' : 'Cloud'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { borderRadius: radius.pill, paddingHorizontal: space.m, paddingVertical: space.xs },
});
