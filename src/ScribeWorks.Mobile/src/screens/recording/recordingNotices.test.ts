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
    expect(model.quietLabel).toMatchObject({ text: 'Clean-up not set up' });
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
});
