/* eslint-disable scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import type { FC } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { runProgress } from '../../../core/pipeline/runProgress';
import type { LocalRecording, PipelineStage } from '../../../core/recordings/types';
import { fonts, useTheme } from '../../../theme';

type StepState = 'done' | 'running' | 'waiting' | 'problem';

interface Step {
  key: 'speakers' | 'transcribe' | 'upload';
  title: string;
  detail: string;
  state: StepState;
  // 0..1 while the step runs.
  fraction?: number;
}

// Stages where the list of steps is useful; before it the row is only being copied, after it the recording is done.
const shown: readonly PipelineStage[] = [
  'queued',
  'diarizing',
  'transcribing',
  'paused_battery',
  'paused_hot',
  'transcribed',
  'uploading',
  'waiting_network',
  'waiting_approval',
];

function speakersStep(rec: LocalRecording): Step | null {
  const s = rec.speakers;
  if (!s) return null;
  switch (s.state) {
    case 'done':
      return {
        key: 'speakers',
        title: s.count === 1 ? 'Found 1 speaker' : `Found ${s.count} speakers`,
        detail: 'On this phone',
        state: 'done',
      };
    case 'skipped':
      return {
        key: 'speakers',
        title: 'Not finding speakers on this phone',
        detail: 'Your server can find them if it gets the audio.',
        state: 'problem',
      };
    case 'failed':
      return {
        key: 'speakers',
        title: "This phone couldn't find the speakers",
        detail: 'Your server can find them if it gets the audio.',
        state: 'problem',
      };
    default: {
      const running = rec.stage === 'diarizing';
      const pct = runProgress(rec).stagePct;
      return {
        key: 'speakers',
        title: 'Finding speakers',
        detail: running ? `${pct}%` : 'Starts first',
        state: running ? 'running' : 'waiting',
        fraction: running ? pct / 100 : undefined,
      };
    }
  }
}

export function stepsFor(rec: LocalRecording, waitingForModel = false): Step[] {
  const speakers = speakersStep(rec);
  const speakersPending = speakers?.state === 'running' || speakers?.state === 'waiting';
  const transcribing = rec.stage === 'transcribing' || rec.stage.startsWith('paused_');
  const transcribed = ['transcribed', 'uploading', 'waiting_network', 'waiting_approval'].includes(
    rec.stage,
  );
  const pct = runProgress(rec).stagePct;
  const transcribe: Step = {
    key: 'transcribe',
    title: 'Transcribing',
    detail: transcribing ? `${pct}% · lines cut where the speaker changes` : 'Next',
    state: transcribed ? 'done' : transcribing && !speakersPending ? 'running' : 'waiting',
    fraction: transcribing && !speakersPending ? pct / 100 : undefined,
  };
  if (transcribed) transcribe.detail = 'Done';
  if (waitingForModel && !transcribed) {
    transcribe.title = 'Waiting for the speech model';
    transcribe.detail = 'Carries on once it is on this phone.';
    transcribe.state = 'waiting';
    transcribe.fraction = undefined;
  }
  const upload: Step = {
    key: 'upload',
    title: 'Upload',
    detail: 'Text and speakers. Audio too, if Upload audio is on.',
    state: rec.stage === 'uploading' ? 'running' : 'waiting',
  };
  return [...(speakers ? [speakers] : []), transcribe, upload];
}

export interface ProcessingStepsProps {
  rec: LocalRecording;
  // The selected speech model is not on the phone yet, so transcribing cannot start.
  waitingForModel?: boolean;
}

export const ProcessingSteps: FC<ProcessingStepsProps> = ({ rec, waitingForModel }) => {
  const { colors } = useTheme();
  if (!shown.includes(rec.stage)) return null;
  const steps = stepsFor(rec, waitingForModel);
  const tone = (state: StepState) =>
    state === 'done' ? colors.ok : state === 'problem' ? colors.wait : colors.info;
  return (
    <View testID="processing-steps" style={styles.root}>
      {steps.map((step, i) => (
        <View
          key={step.key}
          testID={`step-${step.key}`}
          style={[styles.step, i < steps.length - 1 && styles.stepGap]}
        >
          <View style={styles.rail}>
            <View
              style={[
                styles.dot,
                {
                  borderColor: tone(step.state),
                  backgroundColor: step.state === 'done' ? colors.ok : 'transparent',
                  borderStyle: step.state === 'waiting' ? 'dashed' : 'solid',
                },
              ]}
            >
              <Text
                style={{
                  color: step.state === 'done' ? colors.panel : tone(step.state),
                  fontFamily: fonts.bold,
                }}
              >
                {step.state === 'done' ? '✓' : step.state === 'problem' ? '!' : i + 1}
              </Text>
            </View>
            {i < steps.length - 1 ? (
              <View
                testID={`rail-${step.key}`}
                style={[styles.line, { backgroundColor: colors.edge }]}
              />
            ) : null}
          </View>
          <View style={styles.body}>
            <Text
              style={[
                styles.title,
                { color: step.state === 'waiting' ? colors.inkMuted : colors.ink },
              ]}
            >
              {step.title}
            </Text>
            <Text style={[styles.detail, { color: colors.inkMuted }]}>{step.detail}</Text>
            {step.fraction !== undefined ? (
              <View style={[styles.track, { backgroundColor: colors.edge }]}>
                <View
                  style={[
                    styles.fill,
                    { backgroundColor: colors.info, width: `${Math.round(step.fraction * 100)}%` },
                  ]}
                />
              </View>
            ) : null}
          </View>
        </View>
      ))}
      <Text style={[styles.note, { color: colors.inkMuted }]}>
        You can leave this screen. It carries on in the background, and when the phone is locked.
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  root: { gap: 16, paddingVertical: 8 },
  step: { flexDirection: 'row', gap: 16 },
  stepGap: { paddingBottom: 8 },
  rail: { alignItems: 'center', width: 36 },
  line: { flex: 1, width: 2, marginTop: 4 },
  dot: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: 4 },
  title: { fontFamily: fonts.bold, fontSize: 18 },
  detail: { fontFamily: fonts.regular, fontSize: 16 },
  track: { height: 6, borderRadius: 3, overflow: 'hidden', marginTop: 4 },
  fill: { height: 6 },
  note: { fontFamily: fonts.regular, fontSize: 16 },
});
