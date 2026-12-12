import type { FC } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Button, fonts, Icon, LiveText, radius, space, type, useTheme } from '../../../theme';
import { ProblemLine } from './ProblemLine';
import { PART_COUNT, type UseEnrolment } from './useEnrolment';

export interface PassageViewProps {
  enrolment: UseEnrolment;
  passages: string[];
  onBack(): void;
}

const seconds = (ms: number) => Math.floor(ms / 1000);

// P3: the passage to read, the bar of speech so far, and the one button.
export const PassageView: FC<PassageViewProps> = ({ enrolment, passages, onBack }) => {
  const { colors } = useTheme();
  const { step, phase, progress, notice, problem } = enrolment;
  const busy = phase === 'sending' || phase === 'creating';
  const again = Boolean(notice) || Boolean(problem);
  const fill = progress ? Math.min(1, progress.totalSpeechMs / progress.neededMs) : 0;
  // The bar's fill clamps at the needed time, but the total it names may pass it.
  const widest = progress
    ? Math.max(seconds(progress.totalSpeechMs), seconds(progress.neededMs))
    : 0;
  const mark = progress ? progress.minimumMs / progress.neededMs : 0;
  const label =
    phase === 'recording' ? 'Stop' : again ? `Read part ${step} again` : `Start part ${step}`;
  const busyLabel = phase === 'creating' ? 'Making your profile…' : 'Sending…';
  return (
    <View testID="read-part" style={styles.view}>
      <Text style={[type.small, { color: colors.inkMuted }]}>
        Part {step} of {PART_COUNT} · read at your normal pace
      </Text>
      <View style={[styles.passage, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        <Text testID="read-passage" style={[type.transcript, { color: colors.ink }]}>
          {passages[step - 1] ?? ''}
        </Text>
      </View>
      {progress ? (
        <View style={styles.barRow}>
          <View style={[styles.bar, { backgroundColor: colors.edge }]}>
            <View
              testID="read-bar-fill"
              style={[styles.fill, { width: `${fill * 100}%`, backgroundColor: colors.signal }]}
            />
            <View
              testID="read-bar-mark"
              style={[styles.mark, { left: `${mark * 100}%`, backgroundColor: colors.ink }]}
            />
          </View>
          <LiveText
            testID="read-bar-label"
            style={[type.small, { color: colors.inkMuted }]}
            text={`${seconds(progress.totalSpeechMs)} of ${seconds(progress.neededMs)} s`}
            widest={`${widest} of ${seconds(progress.neededMs)} s`}
          />
        </View>
      ) : null}
      {phase === 'recording' ? (
        <View testID="read-level" style={[styles.level, { backgroundColor: colors.edge }]}>
          <View
            style={[
              styles.levelFill,
              { width: `${enrolment.level * 100}%`, backgroundColor: colors.signal },
            ]}
          />
        </View>
      ) : null}
      {notice ? (
        <View testID="read-notice" style={[styles.notice, { backgroundColor: colors.waitSoft }]}>
          <Icon name="warning" color={colors.wait} size={18} />
          <View style={styles.noticeText}>
            <Text style={[type.small, styles.bold, { color: colors.ink }]}>{notice.title}</Text>
            {notice.reason ? (
              <Text style={[type.small, { color: colors.inkDim }]}>{notice.reason}</Text>
            ) : null}
          </View>
        </View>
      ) : null}
      {problem ? <ProblemLine problem={problem} onBack={onBack} /> : null}
      {phase === 'recording' ? (
        <Text style={[type.meta, styles.caption, { color: colors.inkMuted }]}>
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
  barRow: { flexDirection: 'row', alignItems: 'center', gap: space.s },
  bar: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8 },
  mark: { position: 'absolute', top: 0, width: 2, height: 8 },
  level: { height: 6, borderRadius: 3, overflow: 'hidden' },
  levelFill: { height: 6 },
  notice: { flexDirection: 'row', gap: space.s, borderRadius: radius.card, padding: space.m },
  noticeText: { flex: 1, gap: 2 },
  bold: { fontFamily: fonts.bold },
  caption: { textAlign: 'center' },
});
