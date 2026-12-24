import { StyleSheet, Text, View } from 'react-native';
import type { OrUnknown } from '../../../core/compat/known';
import type { AiWhere } from '../../../core/ai/AiApi';
import { chromeText, radius, space, type, useTheme } from '../../../theme';

// The Local / Cloud pill beside a model: green for a model on the person's own network, amber for one that is not.
// A location this build doesn't know has no pill: it can't say where a person's text goes.
export function WherePill({ where }: { where: OrUnknown<AiWhere> }) {
  const { colors } = useTheme();
  if (where === 'unknown') return null;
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
