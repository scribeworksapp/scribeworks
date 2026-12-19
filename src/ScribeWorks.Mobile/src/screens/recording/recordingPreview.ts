import type { PipelineStage } from '../../core/recordings/types';
import type { SourceKind } from '../../core/sources/types';

// What the Recordings list already knows about a row, passed to the recording page as route params so the page can
// draw its header in the first frame, before the recording has loaded. `when` and `duration` are the labels the list
// shows.
export type RecordingPreview = {
  id: string;
  title: string;
  when: string;
  duration: string;
  sourceKind: SourceKind;
  sourceName: string;
  stage: PipelineStage;
  progress?: string;
};

const sourceKinds: Record<SourceKind, true> = { mic: true, file: true, plaud: true };
const stages: Record<PipelineStage, true> = {
  copying: true,
  queued: true,
  diarizing: true,
  transcribing: true,
  paused_battery: true,
  paused_hot: true,
  transcribed: true,
  uploading: true,
  waiting_network: true,
  waiting_approval: true,
  uploaded: true,
  on_server: true,
  failed: true,
};

export type RecordingHref = { pathname: '/recording/[id]'; params: RecordingPreview };

// The expo-router href to the recording page, with the preview as params.
export function recordingHref(p: RecordingPreview): RecordingHref {
  const { progress, ...rest } = p;
  return {
    pathname: '/recording/[id]',
    params: progress === undefined ? rest : { ...rest, progress },
  };
}

type Params = Record<string, string | string[] | undefined>;

// The preview in a page's route params, or null when any field is missing or not a string (a deep link opens as today).
export function readRecordingPreview(params: Params): RecordingPreview | null {
  const { id, title, when, duration, sourceKind, sourceName, stage, progress } = params;
  if (
    typeof id !== 'string' ||
    typeof title !== 'string' ||
    typeof when !== 'string' ||
    typeof duration !== 'string' ||
    typeof sourceKind !== 'string' ||
    typeof sourceName !== 'string' ||
    typeof stage !== 'string'
  ) {
    return null;
  }
  if (!(sourceKind in sourceKinds) || !(stage in stages)) return null;
  const preview: RecordingPreview = {
    id,
    title,
    when,
    duration,
    sourceKind: sourceKind as SourceKind,
    sourceName,
    stage: stage as PipelineStage,
  };
  return typeof progress === 'string' ? { ...preview, progress } : preview;
}
