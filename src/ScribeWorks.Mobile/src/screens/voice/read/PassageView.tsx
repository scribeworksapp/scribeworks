/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import type { FC } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { fonts, Icon, useTheme } from '../../../theme';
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
  const mark = progress ? progress.minimumMs / progress.neededMs : 0;
  const label =
    phase === 'recording'
      ? 'Stop'
      : phase === 'sending'
        ? 'Sending…'
        : phase === 'creating'
          ? 'Making your profile…'
          : again
            ? `Read part ${step} again`
            : `Start part ${step}`;
  return (
    <View testID="read-part" style={styles.view}>
      <Text style={[styles.step, { color: colors.inkMuted }]}>
        Part {step} of {PART_COUNT} · read at your normal pace
      </Text>
      <View style={[styles.passage, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        <Text testID="read-passage" style={[styles.passageText, { color: colors.ink }]}>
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
          <Text testID="read-bar-label" style={[styles.barLabel, { color: colors.inkMuted }]}>
            {seconds(progress.totalSpeechMs)} of {seconds(progress.neededMs)} s
          </Text>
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
            <Text style={[styles.noticeTitle, { color: colors.ink }]}>{notice.title}</Text>
            {notice.reason ? (
              <Text style={[styles.noticeReason, { color: colors.inkDim }]}>{notice.reason}</Text>
            ) : null}
          </View>
        </View>
      ) : null}
      {problem ? <ProblemLine problem={problem} onBack={onBack} /> : null}
      {phase === 'recording' ? (
        <Text style={[styles.caption, { color: colors.inkMuted }]}>
          Moves on by itself after about 10 s of speech. Tap to stop and read again.
        </Text>
      ) : null}
      {problem?.fatal ? null : (
        <Pressable
          testID="read-record"
          accessibilityRole="button"
          disabled={busy}
          onPress={() =>
            void (phase === 'retryCreate' ? enrolment.retryCreate() : enrolment.toggle())
          }
          style={[styles.record, { backgroundColor: colors.signal, opacity: busy ? 0.6 : 1 }]}
        >
          <Icon name={phase === 'recording' ? 'stop' : 'mic'} color={colors.signalInk} size={20} />
          <Text style={[styles.recordText, { color: colors.signalInk }]}>
            {phase === 'retryCreate' ? 'Try again' : label}
          </Text>
        </Pressable>
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  view: { alignSelf: 'stretch', gap: 14 },
  step: { fontSize: 13, fontFamily: fonts.regular },
  passage: { borderWidth: 1, borderRadius: 16, padding: 16 },
  passageText: { fontSize: 20, fontFamily: fonts.regular, lineHeight: 30 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  bar: { flex: 1, height: 8, borderRadius: 4, overflow: 'hidden' },
  fill: { height: 8 },
  mark: { position: 'absolute', top: 0, width: 2, height: 8 },
  barLabel: { fontSize: 13, fontFamily: fonts.medium },
  level: { height: 6, borderRadius: 3, overflow: 'hidden' },
  levelFill: { height: 6 },
  notice: { flexDirection: 'row', gap: 10, borderRadius: 14, padding: 12 },
  noticeText: { flex: 1, gap: 2 },
  noticeTitle: { fontSize: 14, fontFamily: fonts.bold },
  noticeReason: { fontSize: 14, fontFamily: fonts.regular },
  caption: { fontSize: 12, fontFamily: fonts.regular, textAlign: 'center' },
  record: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 16,
    paddingVertical: 14,
  },
  recordText: { fontSize: 16, fontFamily: fonts.bold },
});
