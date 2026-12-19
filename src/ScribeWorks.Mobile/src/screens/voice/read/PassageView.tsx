import type { FC } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, LiveText, radius, space, type, useTheme } from '../../../theme';
import { VoiceNotice } from '../VoiceNotice';
import { ProblemLine } from './ProblemLine';
import { PART_COUNT, type UseEnrolment } from './useEnrolment';

export interface PassageViewProps {
  enrolment: UseEnrolment;
  passages: string[];
  onBack(): void;
}

const seconds = (ms: number) => Math.floor(ms / 1000);
const speechLabel = (ms: number, neededMs: number) =>
  `${seconds(ms)} of ${seconds(neededMs)} s of speech`;
// Before the server has checked the first part it has not said how much is needed.
const NO_SPEECH = '0 s of speech';

// P3, laid out as P14b: the passage at reading size, one bar of the speech kept so far, and the one button.
export const PassageView: FC<PassageViewProps> = ({ enrolment, passages, onBack }) => {
  const { colors } = useTheme();
  const { step, phase, progress, notice, problem } = enrolment;
  const busy = phase === 'sending' || phase === 'creating';
  const again = Boolean(notice) || Boolean(problem);
  const fill = progress ? Math.min(1, progress.totalSpeechMs / progress.neededMs) : 0;
  // The bar's fill clamps at the needed time, but the total it names may pass it.
  const widest = progress
    ? speechLabel(Math.max(progress.totalSpeechMs, progress.neededMs), progress.neededMs)
    : NO_SPEECH;
  const speech = progress ? speechLabel(progress.totalSpeechMs, progress.neededMs) : NO_SPEECH;
  const mark = progress ? progress.minimumMs / progress.neededMs : 0;
  const label =
    phase === 'recording' ? 'Stop' : again ? `Read part ${step} again` : `Start part ${step}`;
  const busyLabel = phase === 'creating' ? 'Making your profile…' : 'Sending…';
  return (
    <View testID="read-part" style={styles.view}>
      <Text style={[type.meta, { color: colors.inkMuted }]}>
        Part {step} of {PART_COUNT} · read at your normal pace
      </Text>
      <View style={[styles.passage, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        <Text testID="read-passage" style={[type.reading, { color: colors.ink }]}>
          {passages[step - 1] ?? ''}
        </Text>
      </View>
      <View style={styles.speech}>
        <View style={[styles.bar, { backgroundColor: colors.edge }]}>
          <View
            testID="read-bar-fill"
            style={[styles.fill, { width: `${fill * 100}%`, backgroundColor: colors.signal }]}
          />
          {progress ? (
            <View
              testID="read-bar-mark"
              style={[styles.mark, { left: `${mark * 100}%`, backgroundColor: colors.ink }]}
            />
          ) : null}
        </View>
        <LiveText
          testID="read-bar-label"
          style={[type.meta, { color: colors.inkMuted }]}
          text={speech}
          widest={widest}
        />
      </View>
      {notice ? (
        <VoiceNotice
          testID="read-notice"
          tone="danger"
          icon="warning"
          title={notice.title}
          line={notice.reason}
        />
      ) : null}
      {problem ? <ProblemLine problem={problem} onBack={onBack} /> : null}
      {phase === 'recording' ? (
        <Text style={[type.meta, { color: colors.inkFaint }]}>
          Moves on by itself after about 10 s of speech. Tap to stop and read again.
        </Text>
      ) : null}
      {problem?.fatal ? null : (
        <View style={styles.action}>
          <Button
            testID="read-record"
            variant="primary"
            icon={phase === 'recording' ? 'stop' : 'mic'}
            label={phase === 'retryCreate' ? 'Try again' : label}
            busyLabel={busyLabel}
            busy={busy}
            haptic="medium"
            onPress={() =>
              void (phase === 'retryCreate' ? enrolment.retryCreate() : enrolment.toggle())
            }
          />
        </View>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  view: { alignSelf: 'stretch', flexGrow: 1, gap: space.m },
  action: { marginTop: 'auto', paddingTop: space.m },
  passage: { borderWidth: 1, borderRadius: radius.card, padding: space.l },
  speech: { gap: space.xs },
  bar: { height: 6, borderRadius: 3, overflow: 'hidden' },
  fill: { height: 6 },
  mark: { position: 'absolute', top: 0, width: 2, height: 6 },
});
