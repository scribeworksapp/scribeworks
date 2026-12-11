/* eslint-disable scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { StyleSheet, Text, View } from 'react-native';
import type { AiWhere } from '../../../core/ai/AiApi';
import { fonts, useTheme } from '../../../theme';

// The Local / Cloud pill beside a model: green for a model on the person's own network, amber for one that is not.
export function WherePill({ where }: { where: AiWhere }) {
  const { colors } = useTheme();
  const local = where === 'local';
  return (
    <View style={[styles.pill, { backgroundColor: local ? colors.okSoft : colors.waitSoft }]}>
      <Text style={[styles.text, { color: local ? colors.ok : colors.wait }]}>
        {local ? 'Local' : 'Cloud'}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  pill: { borderRadius: 999, paddingHorizontal: 12, paddingVertical: 4 },
  text: { fontFamily: fonts.bold, fontSize: 15 },
});
