import type { FC } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { VoiceProfileApi } from '../../../core/voice/VoiceProfileApi';
import type { MicSource } from '../../../core/recorder/MicSource';
import { fonts, Icon, useTheme } from '../../../theme';
import type { ChunkRecorder } from './chunkRecorder';
import { ProblemLine } from './ProblemLine';
import { testWords } from './testWords';
import { useTestIt } from './useTestIt';

export interface TestItPanelProps {
  api: Pick<VoiceProfileApi, 'test'>;
  recorder: ChunkRecorder;
  mic: MicSource;
  onBack(): void;
}

// P4's Test it: say something, then see how strongly it matches the profile. In words, never a number.
export const TestItPanel: FC<TestItPanelProps> = ({ api, recorder, mic, onBack }) => {
  const { colors } = useTheme();
  const test = useTestIt(api, recorder, mic);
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
        <View testID="test-it-result" accessibilityLabel={test.result.label} style={styles.result}>
          <Text
            testID="test-it-pill"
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
          <Text style={[styles.heading, { color: colors.ink }]}>{words.heading}</Text>
          <Text style={[styles.hint, { color: colors.inkMuted }]}>{words.line}</Text>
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
          <Icon name={test.phase === 'recording' ? 'stop' : 'mic'} color={colors.ink} size={18} />
          <Text style={[styles.buttonText, { color: colors.ink }]}>{label}</Text>
        </Pressable>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  panel: { alignSelf: 'stretch', borderWidth: 1, borderRadius: 16, padding: 14, gap: 12 },
  title: { fontSize: 15, fontFamily: fonts.bold },
  hint: { fontSize: 13, fontFamily: fonts.regular, lineHeight: 18 },
  result: { gap: 6 },
  pill: {
    alignSelf: 'flex-start',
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
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  buttonText: { fontSize: 15, fontFamily: fonts.medium },
});
