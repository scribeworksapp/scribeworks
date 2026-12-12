import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { CleanupView } from '../../core/cleanup/types';
import { noRowsHeld, recordingNotices, rowsHeldAfter, type NoticeInput } from './recordingNotices';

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

  describe('the line stays once it has shown', () => {
    const uploaded = { ...base, onServer: true, speakersState: 'done' as const };
    const both = { transcript: 1, summary: 1 };

    it('opening an uploaded recording shows no line', () => {
      expect(recordingNotices(uploaded).statusLine).toBeUndefined();
    });

    it('after the upload line the Uploaded line takes its place, with no bar, on both tabs', () => {
      for (const onTranscript of [true, false]) {
        expect(recordingNotices({ ...uploaded, rowsHeld: both, onTranscript }).statusLine).toEqual({
          text: 'Uploaded · on your server',
          tone: 'info',
        });
      }
    });

    it('a follow-up line is held on the transcript only', () => {
      expect(
        recordingNotices({ ...uploaded, rowsHeld: { transcript: 1, summary: 0 } }).statusLine?.text,
      ).toBe('Uploaded · on your server');
      expect(
        recordingNotices({
          ...uploaded,
          rowsHeld: { transcript: 1, summary: 0 },
          onTranscript: false,
        }).statusLine,
      ).toBeUndefined();
    });

    it('server work shows over it and the Uploaded line returns after', () => {
      const working = recordingNotices({
        ...uploaded,
        rowsHeld: both,
        speakersState: 'running',
        serverSpeakersPct: 40,
      });
      expect(working.statusLine?.text).toBe('Finding speakers · on your server · 40%');
      expect(recordingNotices({ ...uploaded, rowsHeld: both }).statusLine?.text).toBe(
        'Uploaded · on your server',
      );
    });

    it('a failure takes over and Uploaded is not drawn beside it', () => {
      const failed = recordingNotices({
        ...base,
        stage: 'failed',
        error: { stage: 'upload', message: 'Server unreachable' },
        rowsHeld: both,
      });
      expect(failed.statusLine).toBeUndefined();
      expect(failed.notices[0].text).toMatch(/^Upload failed/);
      const audio = recordingNotices({
        ...uploaded,
        rowsHeld: both,
        speakersState: 'needs_audio',
        audioUploaded: false,
        error: { stage: 'upload', message: 'x' },
      });
      expect(audio.statusLine).toBeUndefined();
    });

    it('a banner that comes after the line takes its row, so nothing is pushed down', () => {
      const failed = { ...uploaded, speakersState: 'failed' as const };
      const one = recordingNotices({ ...failed, rowsHeld: both });
      expect(one.notices).toHaveLength(1);
      expect(one.statusLine).toBeUndefined();
      const off = recordingNotices({
        ...uploaded,
        rowsHeld: both,
        cleanup: golden('cleanup-failed'),
      });
      expect(off.notices).toHaveLength(1);
      expect(off.statusLine).toBeUndefined();
    });

    it('a banner that was already under the line keeps its row, and Uploaded fills the other', () => {
      const during = recordingNotices({
        ...base,
        stage: 'uploading',
        progress: 0.5,
        phoneFallback: true,
      });
      const held = rowsHeldAfter(noRowsHeld, during, true);
      expect(held).toEqual({ transcript: 2, summary: 1 });
      const after = recordingNotices({ ...uploaded, phoneFallback: true, rowsHeld: held });
      expect(after.statusLine?.text).toBe('Uploaded · on your server');
      expect(after.notices).toHaveLength(1);
    });

    it('rowsHeldAfter remembers the rows each tab showed', () => {
      const none = recordingNotices(uploaded);
      const upload = recordingNotices({ ...base, stage: 'uploading', progress: 0.5 });
      const follow = recordingNotices({ ...uploaded, speakersState: 'running' });
      expect(rowsHeldAfter(noRowsHeld, none, true)).toEqual(noRowsHeld);
      expect(rowsHeldAfter(noRowsHeld, upload, false)).toEqual(both);
      expect(rowsHeldAfter(noRowsHeld, follow, true)).toEqual({ transcript: 1, summary: 0 });
      expect(rowsHeldAfter(both, follow, true)).toEqual(both);
      expect(rowsHeldAfter(both, none, true)).toEqual(both);
    });
  });
});
