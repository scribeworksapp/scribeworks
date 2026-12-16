import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CleanupView } from '../../core/cleanup/types';
import { recordingNotices, type NoticeInput } from './recordingNotices';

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
