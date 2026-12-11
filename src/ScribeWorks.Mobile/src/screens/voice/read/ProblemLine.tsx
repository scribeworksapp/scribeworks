/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import type { FC } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { fonts, Icon, useTheme } from '../../../theme';
import type { Problem } from './problems';

export interface ProblemLineProps {
  problem: Problem;
  onBack(): void;
}

// One plain line, with the way out when there is one.
export const ProblemLine: FC<ProblemLineProps> = ({ problem, onBack }) => {
  const { colors } = useTheme();
  return (
    <View
      testID="read-problem"
      accessibilityRole="alert"
      style={[styles.box, { backgroundColor: colors.dangerSoft }]}
    >
      <Icon name="warning" color={colors.danger} size={18} />
      <Text style={[styles.text, { color: colors.ink }]}>{problem.line}</Text>
      {problem.action ? (
        <Pressable
          testID="read-problem-action"
          accessibilityRole="button"
          onPress={problem.action === 'settings' ? () => void Linking.openSettings() : onBack}
          style={[styles.button, { borderColor: colors.edgeStrong }]}
        >
          <Text style={[styles.buttonText, { color: colors.ink }]}>
            {problem.action === 'settings' ? 'Open Settings' : 'Back'}
          </Text>
        </Pressable>
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  box: { alignSelf: 'stretch', borderRadius: 14, padding: 12, gap: 8 },
  text: { fontSize: 14, fontFamily: fonts.regular, lineHeight: 20 },
  button: {
    alignSelf: 'flex-start',
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  buttonText: { fontSize: 14, fontFamily: fonts.medium },
});
