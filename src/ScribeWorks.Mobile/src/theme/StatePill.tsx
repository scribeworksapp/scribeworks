import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { PipelineStage } from '../core/recordings/types';
import { useTheme } from './useTheme';
import { durations, useReduceMotion } from './motion';
import { chromeText, fonts, space, type } from './tokens';
import type { ThemeColors } from './tokens';

type Tone = 'info' | 'wait' | 'ok' | 'danger';

// Every stage is a word on a tinted pill (never colour alone), as in design/scr-2-v1/png/states-light.png.
export const stageLabels: Record<PipelineStage, string> = {
  copying: 'Copying',
  queued: 'Queued',
  diarizing: 'Finding speakers',
  transcribing: 'Transcribing',
  paused_battery: 'Paused · battery',
  paused_hot: 'Paused · phone hot',
  transcribed: 'Transcribed',
  uploading: 'Uploading',
  waiting_network: 'Waiting for Wi-Fi',
  waiting_approval: 'Waiting for approval',
  uploaded: 'Synced',
  failed: 'Failed',
};

const stageTones: Record<PipelineStage, Tone> = {
  copying: 'info',
  queued: 'wait',
  diarizing: 'info',
  transcribing: 'info',
  paused_battery: 'wait',
  paused_hot: 'wait',
  transcribed: 'info',
  uploading: 'info',
  waiting_network: 'wait',
  waiting_approval: 'wait',
  uploaded: 'ok',
  failed: 'danger',
};

const showsProgress: PipelineStage[] = ['copying', 'diarizing', 'transcribing', 'uploading'];

export function stageText(stage: PipelineStage, progress: number): string {
  const label = stageLabels[stage];
  if (!showsProgress.includes(stage) || progress <= 0 || progress >= 1) return label;
  return `${label} ${Math.round(progress * 100)}%`;
}

function toneColors(colors: ThemeColors, tone: Tone) {
  return { fg: colors[tone], bg: colors[`${tone}Soft` as const] };
}

// A recording whose model is not on the phone yet cannot move: say so instead of a stage it is not in.
const waitsForModel: PipelineStage[] = ['queued', 'transcribing'];

export interface StatePillProps {
  stage: PipelineStage;
  progress?: number;
  // True while the selected speech model is not ready; the pill then names what it waits for.
  waitingForModel?: boolean;
  // The pipeline stage a failed recording failed in: an upload failure says so.
  failedIn?: string;
}

export function StatePill({ stage, progress = 0, waitingForModel, failedIn }: StatePillProps) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  const waiting = waitingForModel === true && waitsForModel.includes(stage);
  const { fg, bg } = toneColors(colors, waiting ? 'wait' : stageTones[stage]);
  const text = waiting
    ? 'Waiting for model'
    : stage === 'failed' && failedIn === 'upload'
      ? 'Upload failed'
      : stageText(stage, progress);
  return (
    <View style={[styles.pill, { backgroundColor: bg }]} testID={`state-pill-${stage}`}>
      {/* Keyed by the label: a new label fades in (a plain swap under Reduce Motion). */}
      <Animated.Text
        key={text}
        entering={reduceMotion ? undefined : FadeIn.duration(durations.fast)}
        style={[styles.text, { color: fg }]}
        {...chromeText}
      >
        {stage === 'uploaded' ? '✓ ' : ''}
        {text}
      </Animated.Text>
    </View>
  );
}

const styles = StyleSheet.create({
  // flexShrink 0: the pill is as wide as its label and never gives width to a neighbour. The label is laid out with the real font (embedded at build
  // time, see app.json expo-font) so its width is right on the first layout; lineHeight 18 (not 15) fits Noto Sans' ~1.36 em line box so Android does not clip the glyphs.
  pill: {
    flexShrink: 0,
    paddingHorizontal: space.s,
    paddingVertical: space.xs / 2,
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  text: { ...type.small, fontFamily: fonts.bold, flexShrink: 0 },
});
