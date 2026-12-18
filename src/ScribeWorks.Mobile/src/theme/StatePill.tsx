import { StyleSheet, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import type { PipelineStage, ServerRun } from '../core/recordings/types';
import { Icon } from './TabIcon';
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

interface ServerPill {
  text: string;
  widest: string;
  tone: Tone;
  cloud: boolean;
  // Read out in place of the text, which carries the percent.
  label: string;
}

// The server's own word for a row it holds. A state this build doesn't know reads as waiting, never as an empty pill, and
// a running row with no percent says "Server" alone.
export function serverPill(server: ServerRun | undefined | null): ServerPill {
  const widest = 'Server 100%';
  if (server?.state === 'running') {
    const pct = server.progressPct;
    const shown = typeof pct === 'number' && Number.isFinite(pct) && pct > 0;
    const text = shown ? `Server ${Math.round(Math.min(100, pct))}%` : 'Server';
    return {
      text,
      widest,
      tone: 'info',
      cloud: true,
      label: shown
        ? `Transcribing on the server, ${Math.round(Math.min(100, pct))} percent`
        : 'Transcribing on the server',
    };
  }
  if (server?.state === 'done') {
    return {
      text: 'Server',
      widest,
      tone: 'info',
      cloud: true,
      label: 'Transcribed on the server',
    };
  }
  const text = 'Queued on server';
  return { text, widest: text, tone: 'wait', cloud: false, label: text };
}

export interface StatePillProps {
  stage: PipelineStage;
  progress?: number;
  // True while the selected speech model is not ready; the pill then names what it waits for.
  waitingForModel?: boolean;
  // The pipeline stage a failed recording failed in: an upload failure says so.
  failedIn?: string;
  // The server transcribes this row: it never waits for the phone's model, and a queued row waits to upload.
  forServer?: boolean;
  // What the server last said, for a row on the server.
  server?: ServerRun | null;
}

export function StatePill({
  stage,
  progress = 0,
  waitingForModel,
  failedIn,
  forServer,
  server,
}: StatePillProps) {
  const { colors } = useTheme();
  const reduceMotion = useReduceMotion();
  // Without a server row (the recording page's header) an on_server stage keeps its plain word.
  const onServer = stage === 'on_server' && (forServer || server) ? serverPill(server) : null;
  const waitsToUpload = forServer === true && stage === 'queued';
  const waiting = waitingForModel === true && !forServer && waitsForModel.includes(stage);
  const { fg, bg } = toneColors(
    colors,
    onServer ? onServer.tone : waiting || waitsToUpload ? 'wait' : stageTones[stage],
  );
  const fixed = waiting || waitsToUpload || (stage === 'failed' && failedIn === 'upload');
  const text = onServer
    ? onServer.text
    : waiting
      ? 'Waiting for model'
      : waitsToUpload
        ? 'Waiting to upload'
        : stage === 'failed' && failedIn === 'upload'
          ? 'Upload failed'
          : stageText(stage, progress);
  const widest = onServer ? onServer.widest : fixed ? text : widestStageText(stage, progress);
  const prefix = stage === 'uploaded' ? '✓ ' : '';
  return (
    <View
      style={[styles.pill, onServer?.cloud && styles.withIcon, { backgroundColor: bg }]}
      testID={`state-pill-${stage}`}
      {...(onServer ? { accessible: true, accessibilityLabel: onServer.label } : {})}
    >
      {onServer?.cloud && <Icon name="cloud" color={fg} size={14} />}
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
  withIcon: { flexDirection: 'row', alignItems: 'center', gap: space.xs },
  text: { ...type.caption, flexShrink: 0 },
});
