import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CleanupView } from '../../core/cleanup/types';
import type { PipelineStage } from '../../core/recordings/types';
import { recordingNotices, serverRunInput, type NoticeInput } from './recordingNoticeModel';

const golden = (name: string): CleanupView =>
  JSON.parse(
    readFileSync(join(__dirname, '../../../../contracts/cleanup', `${name}.json`), 'utf8'),
  ) as CleanupView;

const base: NoticeInput = {
  onServer: false,
  stage: 'uploaded',
  progress: 1,
  audioUploaded: true,
  hasAudio: true,
  waitingForModel: false,
  speakersState: 'done',
  serverSpeakersPct: null,
  speakersFailure: null,
  phoneFallback: false,
  noticeUploading: false,
  retryProgress: null,
  retryError: null,
  canTryAgain: false,
  summaryFailure: null,
  cleanup: null,
  onTranscript: true,
};

describe('recordingNotices', () => {
  it('processing shows one status line and no info cards', () => {
    const model = recordingNotices({ ...base, stage: 'transcribing', progress: 0.54 });
    expect(model.statusLine).toMatchObject({
      text: 'Transcribing 54% · upload next',
      progress: 0.54,
    });
    expect(model.notices).toEqual([]);
    expect(model.quietLabel).toBeUndefined();
  });

  it('transcribing and finding speakers at 0 have a bar; uploading at 0 or 1 has none', () => {
    for (const stage of ['transcribing', 'diarizing'] as const) {
      expect(recordingNotices({ ...base, stage, progress: 0 }).statusLine).toMatchObject({
        progress: 0,
      });
    }
    for (const progress of [0, 1]) {
      expect(
        recordingNotices({ ...base, stage: 'uploading', progress }).statusLine?.progress,
      ).toBeUndefined();
    }
  });

  it('failed clean-up beats a speakers notice', () => {
    const model = recordingNotices({
      ...base,
      speakersState: 'needs_audio',
      cleanup: golden('cleanup-failed'),
    });
    const [first, second] = model.notices;
    expect(first?.id).toBe('cleanup-failed');
    expect(first?.tone).toBe('failed');
    expect(first?.action).toMatchObject({ kind: 'cleanupRetry', label: 'Retry' });
    expect(second?.id).toBe('no-speakers');
  });

  it('clean-up not set up is a quiet label', () => {
    const model = recordingNotices({ ...base, cleanup: golden('cleanup-not-set-up') });
    expect(model.notices).toEqual([]);
    expect(model.quietLabel).toMatchObject({ text: 'Not set up' });
    expect(model.quietLabel?.reason).toMatch(/admin needs to add an AI model/);
  });

  it('a running clean-up is the status line, not a banner or a label', () => {
    const model = recordingNotices({ ...base, cleanup: golden('cleanup-running') });
    expect(model.statusLine?.text).toBe("Cleaning up 40% · showing raw until it's done");
    expect(model.notices).toEqual([]);
    expect(model.quietLabel).toBeUndefined();
  });

  it('a clean-up waiting for the AI model is the status line, with no label and no mode menu', () => {
    const waiting: CleanupView = {
      ...golden('cleanup-running'),
      state: 'waiting',
      pillLabel: 'Waiting for the AI model',
    };
    const model = recordingNotices({ ...base, cleanup: waiting });
    expect(model.statusLine?.text).toBe("Waiting for the AI model · showing raw until it's done");
    expect(model.quietLabel).toBeUndefined();
  });

  it('speaker and clean-up notices wait for the transcript tab', () => {
    const model = recordingNotices({
      ...base,
      onTranscript: false,
      speakersState: 'needs_audio',
      summaryFailure: 'offline',
    });
    expect(model.notices.map((n) => n.id)).toEqual(['summary-failure']);
  });

  it('a recording on the server has no local pipeline line, so the clean-up line shows', () => {
    const model = recordingNotices({
      ...base,
      onServer: true,
      stage: 'uploading',
      progress: 0.3,
      cleanup: golden('cleanup-running'),
    });
    expect(model.statusLine?.text).toMatch(/^Cleaning up 40%/);
    expect(model.statusLine?.steps).toBeUndefined();
  });

  it('retrying the speakers on the phone is a status line with its progress', () => {
    const model = recordingNotices({ ...base, phoneFallback: true, retryProgress: 0.35 });
    expect(model.statusLine).toMatchObject({
      text: 'Finding speakers 35% · on this phone',
      progress: 0.35,
    });
  });

  it('the server finding speakers carries its percent as the bar', () => {
    const model = recordingNotices({ ...base, speakersState: 'running', serverSpeakersPct: 20 });
    expect(model.statusLine).toMatchObject({ progress: 0.2 });
  });

  it.each(['cleanup-none', 'cleanup-off', 'cleanup-failed'])(
    '%s is a banner, not also a label in the tab row',
    (name) => {
      const model = recordingNotices({ ...base, cleanup: golden(name) });
      expect(model.notices).toHaveLength(1);
      expect(model.quietLabel).toBeUndefined();
    },
  );
});

describe('recordingNotices with a value this build does not know', () => {
  it('a speaker state it does not know shows no finding-speakers line', () => {
    const model = recordingNotices({ ...base, speakersState: 'unknown' });
    expect(model.statusLine).toBeUndefined();
    expect(model.notices).toEqual([]);
  });

  it('a clean-up state it does not know shows the server pill label and no banner', () => {
    const view = {
      ...golden('cleanup-ready'),
      state: 'unknown' as const,
      pillLabel: 'Cleaned · v2',
    };
    const model = recordingNotices({ ...base, cleanup: view });
    expect(model.quietLabel).toEqual({ text: 'Cleaned · v2' });
    expect(model.notices).toEqual([]);
    expect(model.statusLine).toBeUndefined();
  });

  it('a banner it does not know shows its words and no button', () => {
    const failed = golden('cleanup-failed');
    const model = recordingNotices({
      ...base,
      cleanup: { ...failed, banner: { ...failed.banner!, kind: 'unknown' } },
    });
    expect(model.notices).toHaveLength(1);
    expect(model.notices[0].text).toContain(failed.banner!.title);
    expect(model.notices[0].action).toBeUndefined();
  });

  it('an action it does not know has no button, on a banner it does', () => {
    const failed = golden('cleanup-failed');
    const model = recordingNotices({
      ...base,
      cleanup: {
        ...failed,
        banner: { ...failed.banner!, action: { ...failed.banner!.action!, kind: 'unknown' } },
      },
    });
    expect(model.notices).toHaveLength(1);
    expect(model.notices[0].action).toBeUndefined();
  });
});

describe('a recording the server transcribes', () => {
  const working = (over: Partial<NonNullable<NoticeInput['serverRun']>> = {}): NoticeInput => ({
    ...base,
    onServer: true,
    stage: 'on_server',
    progress: 0,
    serverRun: {
      phase: 'working',
      state: 'running',
      progressPct: 62,
      modelLabel: 'Whisper large-v3-turbo',
      ...over,
    },
  });

  it('running shows the percent as the bar, with the model and where it runs', () => {
    const model = recordingNotices(working());
    expect(model.statusLine).toEqual({
      text: 'Transcribing 62% · on your server · Whisper large-v3-turbo',
      progress: 0.62,
      tone: 'info',
    });
    expect(model.notices).toEqual([]);
    expect(model.serverFailure).toBeUndefined();
  });

  it('running with no percent says so without a number or a bar', () => {
    for (const progressPct of [null, undefined, NaN]) {
      const line = recordingNotices(working({ progressPct })).statusLine;
      expect(line?.text).toBe('Transcribing · on your server · Whisper large-v3-turbo');
      expect(line?.progress).toBeUndefined();
    }
  });

  it('a percent outside 0 to 100 is held to it', () => {
    expect(recordingNotices(working({ progressPct: 140 })).statusLine?.progress).toBe(1);
    expect(recordingNotices(working({ progressPct: -3 })).statusLine?.progress).toBe(0);
  });

  it('queued and waiting for the audio are waiting lines with no bar', () => {
    expect(recordingNotices(working({ state: 'queued' })).statusLine).toMatchObject({
      text: 'Queued · on your server · Whisper large-v3-turbo',
      tone: 'wait',
    });
    expect(recordingNotices(working({ state: 'waiting_audio' })).statusLine).toEqual({
      text: 'Waiting for your server · Whisper large-v3-turbo',
      tone: 'wait',
    });
  });

  it.each([undefined, 'something-new', 'failed'])('state %s shows the waiting text', (state) => {
    expect(recordingNotices(working({ state })).statusLine).toEqual({
      text: 'Waiting for your server · Whisper large-v3-turbo',
      tone: 'wait',
    });
  });

  it('done says the transcript is on its way', () => {
    expect(recordingNotices(working({ state: 'done' })).statusLine?.text).toBe(
      'Getting the transcript · from your server',
    );
  });

  it.each<[PipelineStage, RegExp]>([
    ['queued', /^Waiting to upload · your server transcribes next$/],
    ['transcribed', /^Waiting to upload/],
    ['uploading', /^Uploading the audio · your server transcribes next$/],
    ['waiting_network', /^Waiting for Wi-Fi/],
    ['waiting_approval', /^Waiting for approval/],
  ])('on its way there at %s it has a line with no phone steps', (stage, text) => {
    for (const onServer of [false, true]) {
      const model = recordingNotices({
        ...base,
        onServer,
        stage,
        waitingForModel: true,
        serverRun: { phase: 'sending', modelLabel: 'm' },
      });
      expect(model.statusLine?.text).toMatch(text);
      expect(model.statusLine?.steps).toBeUndefined();
    }
  });

  it('the status line has no steps sheet to open', () => {
    expect(recordingNotices(working()).statusLine?.steps).toBeUndefined();
  });

  const failed = (over: Partial<NoticeInput> = {}): NoticeInput => ({
    ...base,
    onServer: true,
    stage: 'failed',
    error: { stage: 'server', message: 'The model ran out of memory.' },
    serverRun: {
      phase: 'failed',
      modelLabel: 'Whisper large-v3-turbo',
      message: 'The model ran out of memory.',
    },
    ...over,
  });

  it('failed offers Try again and Transcribe on this phone, with the row’s own words', () => {
    const model = recordingNotices(failed());
    expect(model.serverFailure).toEqual({
      title: "Your server couldn't transcribe this",
      detail: 'The model ran out of memory. The audio is still on this phone.',
      actions: [
        { kind: 'tryAgainOnServer', label: 'Try again' },
        { kind: 'transcribeOnPhone', label: 'Transcribe on this phone' },
      ],
    });
    expect(model.notices).toEqual([]);
    expect(model.statusLine).toBeUndefined();
  });

  it('failed with no audio on the phone offers only Try again and says why', () => {
    const model = recordingNotices(failed({ hasAudio: false }));
    expect(model.serverFailure?.actions).toEqual([
      { kind: 'tryAgainOnServer', label: 'Try again' },
    ]);
    expect(model.serverFailure?.detail).toContain('no longer on this phone');
  });

  it('a message with no full stop gets one', () => {
    const model = recordingNotices(
      failed({ serverRun: { phase: 'failed', modelLabel: 'm', message: 'Out of memory' } }),
    );
    expect(model.serverFailure?.detail).toMatch(/^Out of memory\. /);
  });

  it.each([
    ['Out of memory. ', /^Out of memory\. The audio/],
    ['  ', /^The audio/],
    [undefined, /^The audio/],
  ])('the message %j leaves no stray full stop', (message, detail) => {
    const model = recordingNotices(
      failed({ serverRun: { phase: 'failed', modelLabel: 'm', message } }),
    );
    expect(model.serverFailure?.detail).toMatch(detail);
  });

  it('a failed phone row is unchanged', () => {
    const model = recordingNotices({
      ...base,
      stage: 'failed',
      error: { stage: 'transcribe', message: 'No space left' },
    });
    expect(model.serverFailure).toBeUndefined();
    expect(model.notices[0]).toMatchObject({
      id: 'failed',
      text: 'Transcription failed · No space left',
      action: { kind: 'retry', label: 'Retry' },
    });
  });

  it('an upload that failed for a server row keeps the upload notice', () => {
    const model = recordingNotices({
      ...base,
      stage: 'failed',
      error: { stage: 'upload', message: 'Offline' },
    });
    expect(model.notices[0]).toMatchObject({ text: 'Upload failed · Offline' });
  });
});

describe('serverRunInput', () => {
  const transcribeOn = { where: 'server' as const, model: 'ref', modelLabel: 'Picked model' };

  it('a phone row has none, even with a server answer left on it', () => {
    expect(
      serverRunInput({
        stage: 'on_server',
        server: { state: 'running', progressPct: 5 },
      }),
    ).toBeUndefined();
    expect(
      serverRunInput({ stage: 'failed', error: { stage: 'server', message: 'x' } }),
    ).toBeUndefined();
  });

  it.each<PipelineStage>([
    'queued',
    'transcribed',
    'uploading',
    'waiting_network',
    'waiting_approval',
  ])('a row for the server at %s is on its way there', (stage) => {
    expect(serverRunInput({ transcribeOn, stage })).toEqual({
      phase: 'sending',
      modelLabel: 'Picked model',
    });
    expect(serverRunInput({ stage })).toBeUndefined();
  });

  it('names the model the server says ran, over the one picked', () => {
    expect(
      serverRunInput({
        transcribeOn,
        stage: 'on_server',
        server: { state: 'running', progressPct: 5, modelLabel: 'Ran model' },
      }),
    ).toMatchObject({ phase: 'working', modelLabel: 'Ran model', progressPct: 5 });
    expect(serverRunInput({ transcribeOn, stage: 'on_server' })).toMatchObject({
      phase: 'working',
      modelLabel: 'Picked model',
      state: undefined,
    });
  });

  it('a failure other than the server’s, and a finished row, have none', () => {
    expect(
      serverRunInput({ transcribeOn, stage: 'failed', error: { stage: 'upload', message: 'x' } }),
    ).toBeUndefined();
    expect(serverRunInput({ transcribeOn, stage: 'uploaded' })).toBeUndefined();
  });

  it('a retried row shows the new failure, not the one before', () => {
    expect(
      serverRunInput({
        transcribeOn,
        stage: 'failed',
        error: { stage: 'server', message: 'Second failure' },
        server: { state: 'failed', progressPct: null, errorLabel: 'First failure' },
      }),
    ).toMatchObject({ phase: 'failed', message: 'Second failure' });
  });
});
