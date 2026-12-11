import type { FC } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { Button, Icon, radius, space, type, useTheme } from '../../../theme';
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
      <Text style={[type.small, { color: colors.ink }]}>{problem.line}</Text>
      {problem.action ? (
        <Button
          testID="read-problem-action"
          variant="secondary"
          size="small"
          label={problem.action === 'settings' ? 'Open Settings' : 'Back'}
          onPress={problem.action === 'settings' ? () => void Linking.openSettings() : onBack}
        />
      ) : null}
    </View>
  );
};

const styles = StyleSheet.create({
  box: {
    alignSelf: 'stretch',
    borderRadius: radius.card,
    padding: space.m,
    gap: space.s,
    alignItems: 'flex-start',
  },
});
