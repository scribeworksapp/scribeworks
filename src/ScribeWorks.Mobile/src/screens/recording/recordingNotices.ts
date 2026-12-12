import type { CleanupView } from '../../core/cleanup/types';
import type { PhoneSpeakers, PipelineStage } from '../../core/recordings/types';
import type { SpeakersState } from '../../core/speakers/SpeakersApi';
import { pickBanner, type BannerTone } from '../../theme/pickBanner';

// What each notice's button does. The component maps a kind to the page's function.
export type NoticeActionKind =
  | 'retry'
  | 'uploadAudio'
  | 'tryAgainSpeakers'
  | 'summaryRetry'
  | 'cleanupRetry'
  | 'cleanupRetryPart'
  | 'cleanupAgain';

export interface NoticeAction {
  kind: NoticeActionKind;
  label: string;
  partIndex?: number | null;
}

// One thing that needs the person. `text` is one line ("Lead · detail"); `detail` is the long form for the sheet.
export interface RecordingNotice {
  id: string;
  tone: BannerTone;
  text: string;
  detail?: string;
  action?: NoticeAction;
  testID?: string;
}

// What the app is doing, on one line (SCR-1133 D3, strips-light.png).
export interface StatusLineModel {
  text: string;
  // 0 to 1; none while the step has no bar.
  progress?: number;
  tone: 'info' | 'wait';
  // Tapping it opens the steps (ProcessingSteps) in the sheet; the follow-up lines have none.
  steps?: boolean;
}

// Clean-up's quiet label at the end of the tab row. `reason` is what a tap says when the label can't be acted on.
export interface QuietLabel {
  text: string;
  reason?: string;
}

export interface NoticeInput {
  // The recording is on the server: its own work is the server's, so the local pipeline has no status line.
  onServer: boolean;
  stage: PipelineStage;
  // 0 to 1, the stage's own progress.
  progress: number;
  error?: { stage: string; message: string };
  audioUploaded: boolean;
  hasAudio: boolean;
  waitingForModel: boolean;
  phoneSpeakers?: PhoneSpeakers;
  speakersState: SpeakersState;
  // The server's own percent while it finds speakers, when it says.
  serverSpeakersPct: number | null;
  speakersFailure: 'pending' | 'other' | null;
  phoneFallback: boolean;
  noticeUploading: boolean;
  retryProgress: number | null;
  retryError: string | null;
  canTryAgain: boolean;
  summaryFailure: 'offline' | 'failed' | null;
  cleanup: CleanupView | null;
  // The speaker and clean-up notices belong to the transcript; the rest show on both tabs.
  onTranscript: boolean;
  // How many rows each tab already showed during this visit. After the upload the Uploaded line fills a row that would
  // go empty, so what is under it does not jump up.
  rowsHeld?: RowsHeld;
}

// The status line and the banner are one row each, of the same height.
export interface RowsHeld {
  transcript: number;
  summary: number;
}

export const noRowsHeld: RowsHeld = { transcript: 0, summary: 0 };

export interface RecordingNoticeModel {
  statusLine?: StatusLineModel;
  notices: RecordingNotice[];
  quietLabel?: QuietLabel;
}

function pipelineStatus(input: NoticeInput): StatusLineModel | undefined {
  if (input.onServer) return undefined;
  const shown = Math.min(1, Math.max(0, input.progress));
  const pct = Math.round(shown * 100);
  // Transcribing and finding speakers show the bar from 0 to 100 so the line does not grow when the stage starts.
  const progress = shown;
  // Uploads report no progress: the value is what the last stage left (1 after transcribing, 0 after a restart), so a bar
  // there would be false. Only a value between 0 and 1 gets one.
  const uploadProgress = input.progress > 0 && input.progress < 1 ? input.progress : undefined;
  const phoneSkipped =
    input.phoneSpeakers?.state === 'skipped' || input.phoneSpeakers?.state === 'failed';
  if (input.waitingForModel && (input.stage === 'queued' || input.stage === 'transcribing')) {
    return { text: 'Waiting for the speech model · downloading', tone: 'wait' };
  }
  switch (input.stage) {
    case 'queued':
      return { text: 'Queued · starts after the recording before it', tone: 'wait' };
    case 'diarizing':
      return { text: `Finding speakers ${pct}% · on this phone`, progress, tone: 'info' };
    case 'transcribing':
      return {
        text: phoneSkipped
          ? `Transcribing ${pct}% · speakers on server · upload next`
          : `Transcribing ${pct}% · upload next`,
        progress,
        tone: 'info',
      };
    case 'paused_battery':
      return {
        text: 'Paused · battery below 20% · plug in to carry on',
        progress: input.progress,
        tone: 'wait',
      };
    case 'paused_hot':
      return {
        text: 'Paused · phone hot · carries on when it cools',
        progress: input.progress,
        tone: 'wait',
      };
    case 'transcribed':
      return { text: 'Transcribed · upload next', tone: 'info' };
    case 'uploading':
      return {
        text: `Uploading ${pct}% · text and speakers, then audio`,
        progress: uploadProgress,
        tone: 'info',
      };
    case 'waiting_network':
      return { text: 'Waiting for Wi-Fi · or allow mobile data once', tone: 'wait' };
    case 'waiting_approval':
      return { text: 'Waiting for approval · nothing uploads yet', tone: 'wait' };
    default:
      return undefined;
  }
}

function followUpStatus(input: NoticeInput): StatusLineModel | undefined {
  if (!input.onTranscript) return undefined;
  if (input.retryProgress !== null) {
    const pct = Math.round(input.retryProgress * 100);
    return {
      text: `Finding speakers ${pct}% · on this phone`,
      progress: input.retryProgress,
      tone: 'info',
    };
  }
  if (input.speakersState === 'queued' || input.speakersState === 'running') {
    const pct = input.serverSpeakersPct === null ? '' : ` · ${input.serverSpeakersPct}%`;
    return {
      text: `Finding speakers · on your server${pct}`,
      progress: input.serverSpeakersPct === null ? undefined : input.serverSpeakersPct / 100,
      tone: 'info',
    };
  }
  const view = input.cleanup;
  if (view && (view.state === 'queued' || view.state === 'running')) {
    return {
      text: `${view.pillLabel} · showing raw until it's done`,
      progress: view.progress ? view.progress.percent / 100 : undefined,
      tone: 'info',
    };
  }
  return undefined;
}

// Only where the line already showed, and never where a banner has taken its row: both at once would push the page down.
function uploadedStatus(input: NoticeInput, hasBanner: boolean): StatusLineModel | undefined {
  const held = (input.rowsHeld ?? noRowsHeld)[input.onTranscript ? 'transcript' : 'summary'];
  // A failure that says the upload failed has its banner; the line does not say Uploaded beside it.
  if (input.stage !== 'uploaded' || input.error?.stage === 'upload') return undefined;
  return held > (hasBanner ? 1 : 0)
    ? { text: 'Uploaded · on your server', tone: 'info' }
    : undefined;
}

// Counted only while a line shows: a banner alone holds no row. The upload's line is on both tabs.
export function rowsHeldAfter(
  held: RowsHeld,
  model: RecordingNoticeModel,
  onTranscript: boolean,
): RowsHeld {
  if (!model.statusLine) return held;
  const rows = model.notices.length > 0 ? 2 : 1;
  const other = model.statusLine.steps ? 1 : 0;
  return {
    transcript: Math.max(held.transcript, onTranscript ? rows : other),
    summary: Math.max(held.summary, onTranscript ? other : rows),
  };
}

// "this phone couldn't finish" and its two siblings, in the words of today's PhoneSpeakersNotice.
export function phoneReason(speakers: PhoneSpeakers | undefined): string {
  if (speakers?.state === 'failed') return "this phone couldn't finish";
  if (speakers?.state === 'skipped' && speakers.reason === 'too_slow')
    return 'this phone is too slow';
  return "the models aren't on this phone";
}

function failedStage(error: { stage: string; message: string }): string {
  if (error.stage === 'upload') return 'Upload failed';
  if (error.stage === 'transcribe' || error.stage === 'transcribing') return 'Transcription failed';
  return 'Failed';
}

function pipelineNotices(input: NoticeInput): RecordingNotice[] {
  if (input.stage !== 'failed') return [];
  return [
    {
      id: 'failed',
      tone: 'failed',
      text: `${failedStage(input.error ?? { stage: '', message: '' })}${input.error ? ` · ${input.error.message}` : ''}`,
      action: { kind: 'retry', label: 'Retry' },
    },
  ];
}

function speakerNotices(input: NoticeInput): RecordingNotice[] {
  if (!input.onTranscript) return [];
  const notices: RecordingNotice[] = [];
  const retrying = input.retryProgress !== null;
  const needsAudio = input.speakersState === 'needs_audio';
  if (needsAudio && input.error?.stage === 'upload' && !input.audioUploaded) {
    notices.push({
      id: 'audio-upload-failed',
      tone: 'failed',
      text: 'Audio upload failed · you can try again',
      detail: "The audio didn't upload. You can try again.",
      action: { kind: 'uploadAudio', label: 'Try again' },
      testID: 'audio-upload-failed',
    });
  }
  if (input.phoneFallback || retrying) {
    const offerUpload = input.hasAudio && !input.noticeUploading && !retrying;
    const action: NoticeAction | undefined =
      input.canTryAgain && !retrying
        ? { kind: 'tryAgainSpeakers', label: 'Try again' }
        : offerUpload
          ? { kind: 'uploadAudio', label: 'Upload audio' }
          : undefined;
    notices.push({
      id: 'phone-speakers',
      tone: 'needs',
      text: retrying
        ? `Speakers · finding ${Math.round((input.retryProgress ?? 0) * 100)}%`
        : `Speakers · ${phoneReason(input.phoneSpeakers)}`,
      detail: input.retryError ?? undefined,
      action,
    });
  } else if (needsAudio) {
    const action: NoticeAction | undefined =
      input.hasAudio && !input.noticeUploading
        ? { kind: 'uploadAudio', label: 'Upload audio' }
        : undefined;
    notices.push({
      id: 'no-speakers',
      tone: 'needs',
      text: input.noticeUploading
        ? 'No speakers · uploading audio…'
        : input.hasAudio
          ? 'No speakers · audio stayed on phone'
          : 'No speakers · audio is no longer on this phone',
      action,
    });
  }
  if (input.speakersFailure === 'pending') {
    notices.push({
      id: 'speakers-failure',
      tone: 'needs',
      text: 'Speakers · wait for an admin to approve this phone',
      testID: 'speakers-failure',
    });
  } else if (input.speakersFailure === 'other') {
    notices.push({
      id: 'speakers-failure',
      tone: 'failed',
      text: "Speakers · couldn't be loaded from your server",
      testID: 'speakers-failure',
    });
  }
  if (input.speakersState === 'failed') {
    notices.push({
      id: 'identifying-failed',
      tone: 'failed',
      text: "Speakers · couldn't be identified · try again on the web",
    });
  }
  return notices;
}

function summaryNotices(input: NoticeInput): RecordingNotice[] {
  if (!input.summaryFailure) return [];
  return [
    {
      id: 'summary-failure',
      tone: 'failed',
      text:
        input.summaryFailure === 'offline'
          ? "Summary · can't reach your server"
          : "Summary · couldn't be loaded",
      detail:
        input.summaryFailure === 'offline'
          ? "Can't reach your server, so the summary can't load."
          : "The summary couldn't be loaded.",
      action: { kind: 'summaryRetry', label: 'Try again' },
      testID: 'summary-retry',
    },
  ];
}

function cleanupNotices(input: NoticeInput): RecordingNotice[] {
  const banner = input.cleanup?.banner;
  if (!input.onTranscript || !banner) return [];
  const text = `${banner.title} · ${banner.text}`;
  const action = banner.action;
  const kinds: Partial<Record<string, { tone: BannerTone; kind: NoticeActionKind }>> = {
    failed: { tone: 'failed', kind: 'cleanupRetry' },
    off: { tone: 'suggestion', kind: 'cleanupAgain' },
    partFailed: { tone: 'needs', kind: 'cleanupRetryPart' },
    vocabularyChanged: { tone: 'suggestion', kind: 'cleanupAgain' },
  };
  const found = kinds[banner.kind];
  if (!found) return [];
  return [
    {
      id: `cleanup-${banner.kind}`,
      tone: found.tone,
      text,
      detail: banner.text,
      action: action
        ? { kind: found.kind, label: action.label, partIndex: action.partIndex }
        : undefined,
    },
  ];
}

// The label at the end of the tab row, from the clean-up view; none while clean-up runs (the status line says it).
export function cleanupQuietLabel(view: CleanupView | null): QuietLabel | undefined {
  if (!view) return undefined;
  if (view.state === 'notSetUp') {
    return { text: 'Not set up', reason: view.banner?.text };
  }
  // Running is the status line; none, off and failed have a button, so they are the banner.
  if (['queued', 'running', 'none', 'off', 'failed'].includes(view.state)) return undefined;
  return { text: view.banner?.kind === 'keptRaw' ? view.banner.title : view.pillLabel };
}

// SCR-1133 D3 and D4: one status line while something runs, a list of what needs the person, and a quiet label.
export function recordingNotices(input: NoticeInput): RecordingNoticeModel {
  const pipelineLine = pipelineStatus(input);
  const { banner, rest } = pickBanner([
    ...pipelineNotices(input),
    ...speakerNotices(input),
    ...cleanupNotices(input),
    // Within a tone the summary comes last: it is the least about this recording's own work.
    ...summaryNotices(input),
  ]);
  return {
    statusLine: pipelineLine
      ? { ...pipelineLine, steps: true }
      : (followUpStatus(input) ?? uploadedStatus(input, banner !== undefined)),
    // The banner first, then the rest in the order the sheet lists them.
    notices: banner ? [banner, ...rest] : [],
    quietLabel: input.onTranscript ? cleanupQuietLabel(input.cleanup) : undefined,
  };
}
