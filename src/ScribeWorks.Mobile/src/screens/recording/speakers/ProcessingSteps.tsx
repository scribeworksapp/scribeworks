import type { FC } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { runProgress } from '../../../core/pipeline/runProgress';
import type { LocalRecording, PipelineStage } from '../../../core/recordings/types';
import { fonts, space, type, useTheme } from '../../../theme';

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
                style={[
                  styles.dotText,
                  { color: step.state === 'done' ? colors.panel : tone(step.state) },
                ]}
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
              testID={`step-title-${step.key}`}
              style={[
                styles.title,
                { color: step.state === 'waiting' ? colors.inkMuted : colors.ink },
              ]}
            >
              {step.title}
            </Text>
            <Text
              testID={`step-detail-${step.key}`}
              // The percent leads and stays; its long tail would wrap, and the step then grows when it starts running.
              numberOfLines={step.fraction === undefined ? undefined : 1}
              style={[styles.detail, { color: colors.inkMuted }]}
            >
              {step.detail}
            </Text>
          </View>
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
      ))}
      <Text style={[styles.note, { color: colors.inkMuted }]}>
        You can leave this screen. It carries on in the background, and when the phone is locked.
      </Text>
    </View>
  );
};

const dot = 28; // P4e draws the step dots at 28 dp
const styles = StyleSheet.create({
  root: { gap: space.m, paddingVertical: space.s, paddingHorizontal: space.edge },
  step: { flexDirection: 'row', gap: space.m },
  stepGap: { paddingBottom: space.s },
  rail: { alignItems: 'center', width: dot },
  line: { flex: 1, width: 2, marginTop: space.xs },
  dot: {
    width: dot,
    height: dot,
    borderRadius: dot / 2,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dotText: { ...type.small, fontFamily: fonts.bold },
  body: { flex: 1, gap: space.xs },
  title: { ...type.body, fontFamily: fonts.bold },
  detail: { ...type.small },
  // Under the detail, over the step's bottom padding: a step is the same height with and without its bar.
  track: {
    position: 'absolute',
    left: dot + space.m,
    right: 0,
    bottom: 0,
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  fill: { height: 4 },
  note: { ...type.small },
});
