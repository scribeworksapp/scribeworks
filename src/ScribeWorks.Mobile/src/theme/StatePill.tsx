import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { PipelineStage } from '../core/recordings/types';
import { useTheme } from './useTheme';
import { durations, useReduceMotion } from './motion';
import { LiveText } from './LiveText';
import { chromeText, radius, space, type } from './tokens';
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
  on_server: 'On server',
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
  on_server: 'info',
  failed: 'danger',
};

const showsProgress: PipelineStage[] = ['copying', 'diarizing', 'transcribing', 'uploading'];

export function stageText(stage: PipelineStage, progress: number): string {
  const label = stageLabels[stage];
  if (!showsProgress.includes(stage) || progress <= 0 || progress >= 1) return label;
  return `${label} ${Math.round(progress * 100)}%`;
}

// The longest text a stage can show: its label at 100%, so the pill keeps one width across the whole progress. Upload
// never reports a fraction today, so without one its pill is only as wide as its label.
function widestStageText(stage: PipelineStage, progress: number): string {
  const label = stageLabels[stage];
  if (!showsProgress.includes(stage)) return label;
  if (stage === 'uploading' && !(progress > 0 && progress < 1)) return label;
  return `${label} 100%`;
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
  const widest =
    waiting || (stage === 'failed' && failedIn === 'upload')
      ? text
      : widestStageText(stage, progress);
  const prefix = stage === 'uploaded' ? '✓ ' : '';
  return (
    <View style={[styles.pill, { backgroundColor: bg }]} testID={`state-pill-${stage}`}>
      {/* Keyed by the label: a new label fades in (a plain swap under Reduce Motion). */}
      <Animated.View
        key={text}
        testID={`pill-label-${stage}`}
        entering={reduceMotion ? undefined : FadeIn.duration(durations.fast)}
      >
        <LiveText
          text={`${prefix}${text}`}
          widest={`${prefix}${widest}`}
          style={[styles.text, { color: fg }]}
          {...chromeText}
        />
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  // flexShrink 0: the pill is as wide as its label and never gives width to a neighbour. The label is laid out with the real font (embedded at build
  // time, see app.json expo-font) so its width is right on the first layout.
  pill: {
    flexShrink: 0,
    paddingHorizontal: 7, // the mock-up's .pill padding is 2px 7px (scr-1133-phone-density-mockups.html)
    paddingVertical: space.xs / 2,
    borderRadius: radius.pill,
    alignSelf: 'flex-start',
  },
  text: { ...type.caption, flexShrink: 0 },
});
