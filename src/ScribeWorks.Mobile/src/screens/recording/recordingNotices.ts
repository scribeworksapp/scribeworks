import type { CleanupBannerKind, CleanupView } from '../../core/cleanup/types';
import type { LocalRecording, PhoneSpeakers, PipelineStage } from '../../core/recordings/types';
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
  | 'cleanupAgain'
  // Send a failed server run to the server again, or give it to the phone's own model.
  | 'tryAgainOnServer'
  | 'transcribeOnPhone';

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

// A row the server transcribes, as the page shows it: on its way there, while the server works, or after it failed.
export interface ServerRunInput {
  phase: 'sending' | 'working' | 'failed';
  // The server's own word for how far it is; one this app does not know yet counts as waiting.
  state?: string;
  progressPct?: number | null;
  // The model that really runs or ran it.
  modelLabel: string;
  // Why it failed, as the row stored it.
  message?: string;
}

// The stages of a row that still has to reach the server. A restart puts an upload back to 'transcribed'.
const sendingStages = new Set<PipelineStage>([
  'queued',
  'transcribed',
  'uploading',
  'waiting_network',
  'waiting_approval',
]);

// What the page shows for a row the server transcribes, from the row alone. A row handed back to the phone has no
// `transcribeOn`, so it gets none of this.
export function serverRunInput(
  rec: Pick<LocalRecording, 'transcribeOn' | 'stage' | 'server' | 'error'>,
): ServerRunInput | undefined {
  if (!rec.transcribeOn) return undefined;
  const modelLabel = rec.server?.modelLabel || rec.transcribeOn.modelLabel;
  if (sendingStages.has(rec.stage)) return { phase: 'sending', modelLabel };
  if (rec.stage === 'on_server') {
    return {
      phase: 'working',
      state: rec.server?.state,
      progressPct: rec.server?.progressPct ?? null,
      modelLabel,
    };
  }
  if (rec.stage === 'failed' && rec.error?.stage === 'server') {
    return {
      phase: 'failed',
      modelLabel,
      message: rec.error.message || rec.server?.errorLabel,
    };
  }
  return undefined;
}

export interface NoticeInput {
  // The recording is on the server, transcript and all: the local pipeline has no status line.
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
  serverRun?: ServerRunInput;
}

// The card that stands in for the transcript when the server could not make one.
export interface ServerFailureModel {
  title: string;
  detail: string;
  actions: NoticeAction[];
}

export interface RecordingNoticeModel {
  statusLine?: StatusLineModel;
  serverFailure?: ServerFailureModel;
  notices: RecordingNotice[];
  quietLabel?: QuietLabel;
}

const waitingForWifi: StatusLineModel = {
  text: 'Waiting for Wi-Fi · or allow mobile data once',
  tone: 'wait',
};
const waitingForApproval: StatusLineModel = {
  text: 'Waiting for approval · nothing uploads yet',
  tone: 'wait',
};

function pipelineStatus(input: NoticeInput): StatusLineModel | undefined {
  if (input.serverRun || input.onServer) return undefined;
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
      return waitingForWifi;
    case 'waiting_approval':
      return waitingForApproval;
    default:
      return undefined;
  }
}

function sendingStatus(stage: PipelineStage): StatusLineModel {
  if (stage === 'waiting_network') return waitingForWifi;
  if (stage === 'waiting_approval') return waitingForApproval;
  return stage === 'uploading'
    ? { text: 'Uploading the audio · your server transcribes next', tone: 'info' }
    : { text: 'Waiting to upload · your server transcribes next', tone: 'wait' };
}

function serverStatus(input: NoticeInput): StatusLineModel | undefined {
  const run = input.serverRun;
  if (run?.phase === 'sending') return sendingStatus(input.stage);
  if (run?.phase !== 'working') return undefined;
  const where = `on your server · ${run.modelLabel}`;
  switch (run.state) {
    case 'running': {
      if (run.progressPct == null || !Number.isFinite(run.progressPct))
        return { text: `Transcribing · ${where}`, tone: 'info' };
      const pct = Math.round(Math.min(100, Math.max(0, run.progressPct)));
      return { text: `Transcribing ${pct}% · ${where}`, progress: pct / 100, tone: 'info' };
    }
    case 'queued':
      return { text: `Queued · ${where}`, tone: 'wait' };
    case 'done':
      return { text: 'Getting the transcript · from your server', tone: 'info' };
    default:
      return { text: `Waiting for your server · ${run.modelLabel}`, tone: 'wait' };
  }
}

function serverFailure(input: NoticeInput): ServerFailureModel | undefined {
  const run = input.serverRun;
  if (run?.phase !== 'failed') return undefined;
  const said = run.message?.trim();
  const reason = said ? `${said}${/[.!?”"]$/.test(said) ? '' : '.'} ` : '';
  const actions: NoticeAction[] = [{ kind: 'tryAgainOnServer', label: 'Try again' }];
  // The phone can only transcribe audio it still has.
  if (input.hasAudio)
    actions.push({ kind: 'transcribeOnPhone', label: 'Transcribe on this phone' });
  return {
    title: "Your server couldn't transcribe this",
    detail: `${reason}${
      input.hasAudio
        ? 'The audio is still on this phone.'
        : 'The audio is no longer on this phone, so only the server can try again.'
    }`,
    actions,
  };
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
  if (view && (view.state === 'queued' || view.state === 'running' || view.state === 'waiting')) {
    return {
      text: `${view.pillLabel} · showing raw until it's done`,
      progress: view.progress ? view.progress.percent / 100 : undefined,
      tone: 'info',
    };
  }
  return undefined;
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
  // A failed server run has its own card.
  if (input.stage !== 'failed' || input.serverRun?.phase === 'failed') return [];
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
  // The kinds with no entry (running, keptRaw, notSetUp) are shown elsewhere, not as a notice.
  const kinds: Partial<Record<CleanupBannerKind, { tone: BannerTone; kind: NoticeActionKind }>> = {
    failed: { tone: 'failed', kind: 'cleanupRetry' },
    off: { tone: 'suggestion', kind: 'cleanupAgain' },
    partFailed: { tone: 'needs', kind: 'cleanupRetryPart' },
    vocabularyChanged: { tone: 'suggestion', kind: 'cleanupAgain' },
  };
  // A banner this build doesn't know shows its title and text and no button; so does an action it doesn't know.
  if (banner.kind === 'unknown') {
    return [{ id: 'cleanup-unknown', tone: 'suggestion', text, detail: banner.text }];
  }
  const found = kinds[banner.kind];
  if (!found) return [];
  return [
    {
      id: `cleanup-${banner.kind}`,
      tone: found.tone,
      text,
      detail: banner.text,
      action:
        action && action.kind !== 'unknown'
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
  // Running and waiting for the model are the status line; none, off and failed have a button, so they are the banner.
  if (['queued', 'running', 'waiting', 'none', 'off', 'failed'].includes(view.state))
    return undefined;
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
      : (serverStatus(input) ?? followUpStatus(input)),
    serverFailure: serverFailure(input),
    // The banner first, then the rest in the order the sheet lists them.
    notices: banner ? [banner, ...rest] : [],
    quietLabel: input.onTranscript ? cleanupQuietLabel(input.cleanup) : undefined,
  };
}
