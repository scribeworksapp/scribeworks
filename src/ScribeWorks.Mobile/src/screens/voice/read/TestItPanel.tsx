/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import type { FC } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fonts, Icon, useTheme } from '../../../theme';
import { ProblemLine } from './ProblemLine';
import { testWords } from './testWords';
import type { UseTestIt } from './useTestIt';

export interface TestItPanelProps {
  // The screen owns the clip, so its close and Done buttons can stop it.
  test: UseTestIt;
  onBack(): void;
}

// P4's Test it: say something, then see how strongly it matches the profile. In words, never a number.
export const TestItPanel: FC<TestItPanelProps> = ({ test, onBack }) => {
  const { colors } = useTheme();
  const words = test.result ? testWords(test.result.strength) : null;
  const label =
    test.phase === 'recording'
      ? 'Stop'
      : test.phase === 'sending'
        ? 'Checking…'
        : test.result || test.problem
          ? 'Test again'
          : 'Start';
  return (
    <View
      testID="test-it-panel"
      style={[styles.panel, { backgroundColor: colors.panel, borderColor: colors.edge }]}
    >
      <Text style={[styles.title, { color: colors.ink }]}>Test it: say something</Text>
      <Text style={[styles.hint, { color: colors.inkMuted }]}>
        Say a sentence or two, the way you talk in meetings.
      </Text>
      {words && test.result ? (
        <View testID="test-it-result" style={[styles.result, { borderColor: colors.edge }]}>
          <Text
            testID="test-it-pill"
            accessibilityLabel={test.result.label}
            style={[
              styles.pill,
              { backgroundColor: colors.okSoft, color: colors.ok },
              test.result.strength === 'weak' && {
                backgroundColor: colors.waitSoft,
                color: colors.wait,
              },
            ]}
          >
            {words.pill}
          </Text>
          <View style={styles.resultText}>
            <Text style={[styles.heading, { color: colors.ink }]}>{words.heading}</Text>
            <Text style={[styles.hint, { color: colors.inkMuted }]}>{words.line}</Text>
          </View>
        </View>
      ) : null}
      {test.problem ? <ProblemLine problem={test.problem} onBack={onBack} /> : null}
      {test.problem?.fatal ? null : (
        <Pressable
          testID="test-it-button"
          accessibilityRole="button"
          disabled={test.phase === 'sending'}
          onPress={() => void test.toggle()}
          style={[styles.button, { borderColor: colors.edgeStrong }]}
        >
          <Icon
            name={test.phase === 'recording' ? 'stop' : 'mic'}
            color={colors.inkMuted}
            size={18}
          />
          <Text style={[styles.buttonText, { color: colors.inkMuted }]}>{label}</Text>
        </Pressable>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  panel: { alignSelf: 'stretch', borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 },
  title: { fontSize: 15, fontFamily: fonts.bold },
  hint: { fontSize: 13, fontFamily: fonts.regular, lineHeight: 18 },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  resultText: { flex: 1, gap: 4 },
  pill: {
    alignSelf: 'center',
    borderRadius: 10,
    paddingHorizontal: 10,
    paddingVertical: 3,
    fontSize: 12,
    fontFamily: fonts.bold,
    overflow: 'hidden',
  },
  heading: { fontSize: 16, fontFamily: fonts.bold },
  button: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  buttonText: { fontSize: 14, fontFamily: fonts.regular },
});
