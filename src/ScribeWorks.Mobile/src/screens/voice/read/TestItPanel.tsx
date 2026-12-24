import type { FC } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, chromeText, fonts, radius, space, type, useTheme } from '../../../theme';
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
  const words = test.result ? testWords(test.result.strength, test.result.label) : null;
  const label =
    test.phase === 'recording' ? 'Stop' : test.result || test.problem ? 'Test again' : 'Start';
  return (
    <View
      testID="test-it-panel"
      style={[styles.panel, { backgroundColor: colors.panel, borderColor: colors.edge }]}
    >
      <Text style={[type.body, styles.title, { color: colors.ink }]}>Test it: say something</Text>
      <Text style={[type.small, { color: colors.inkMuted }]}>
        Say a sentence or two, the way you talk in meetings.
      </Text>
      {words && test.result ? (
        <View testID="test-it-result" style={[styles.result, { borderColor: colors.edge }]}>
          <Text
            testID="test-it-pill"
            accessibilityLabel={test.result.label}
            {...chromeText}
            style={[
              type.caption,
              styles.pill,
              test.result.strength === 'unknown'
                ? { backgroundColor: colors.infoSoft, color: colors.info }
                : { backgroundColor: colors.okSoft, color: colors.ok },
              test.result.strength === 'weak' && {
                backgroundColor: colors.waitSoft,
                color: colors.wait,
              },
            ]}
          >
            {words.pill}
          </Text>
          <View style={styles.resultText}>
            <Text style={[type.body, styles.title, { color: colors.ink }]}>{words.heading}</Text>
            <Text style={[type.small, { color: colors.inkMuted }]}>{words.line}</Text>
          </View>
        </View>
      ) : null}
      {test.problem ? <ProblemLine problem={test.problem} onBack={onBack} /> : null}
      {test.problem?.fatal ? null : (
        <View style={styles.action}>
          <Button
            testID="test-it-button"
            variant="secondary"
            size="small"
            icon={test.phase === 'recording' ? 'stop' : 'mic'}
            label={label}
            busyLabel="Checking…"
            busy={test.phase === 'sending'}
            haptic="medium"
            onPress={() => void test.toggle()}
          />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  panel: {
    alignSelf: 'stretch',
    borderWidth: 1,
    borderRadius: radius.card,
    padding: space.m,
    gap: space.m,
  },
  title: { fontFamily: fonts.bold },
  result: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    borderWidth: 1,
    borderRadius: radius.control,
    padding: space.m,
  },
  resultText: { flex: 1, gap: space.xs },
  pill: {
    alignSelf: 'center',
    borderRadius: radius.pill,
    paddingHorizontal: space.s,
    paddingVertical: space.xs,
    overflow: 'hidden',
  },
  action: { alignSelf: 'flex-start' },
});
