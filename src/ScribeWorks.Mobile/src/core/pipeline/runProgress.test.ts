import { describe, expect, it } from 'vitest';
import { rowWithSpeakers } from '../recordings/speakerRows.fixture';
import type { ServerRun } from '../recordings/types';
import { SPEAKERS_SHARE } from '../speakers/speakerTuning';
import { runProgress } from './runProgress';

describe('runProgress', () => {
  it('diarizing: the stage percent is its own and the bar takes the speakers share', () => {
    const r = runProgress(rowWithSpeakers('running', { stage: 'diarizing', progress: 0.4 }));
    expect(r.stage).toBe('speakers');
    expect(r.stagePct).toBe(40);
    expect(r.overall).toBeCloseTo(0.4 * SPEAKERS_SHARE);
  });

  it('transcribing after speakers: the bar starts at the speakers share', () => {
    const r = runProgress(rowWithSpeakers('done', { stage: 'transcribing', progress: 0.63 }));
    expect(r.stage).toBe('transcribe');
    expect(r.stagePct).toBe(63);
    expect(r.overall).toBeCloseTo(SPEAKERS_SHARE + (1 - SPEAKERS_SHARE) * 0.63);
  });

  it('skipped speakers: transcription takes the whole bar', () => {
    const r = runProgress(rowWithSpeakers('skipped', { stage: 'transcribing', progress: 0.5 }));
    expect(r.overall).toBeCloseTo(0.5);
  });

  it('failed speakers: transcription takes the whole bar', () => {
    const r = runProgress(rowWithSpeakers('failed', { stage: 'transcribing', progress: 0.25 }));
    expect(r.overall).toBeCloseTo(0.25);
  });

  it('an old row without speakers behaves as skipped', () => {
    const row = rowWithSpeakers('done', { stage: 'transcribing', progress: 0.5 });
    delete row.speakers;
    expect(runProgress(row).overall).toBeCloseTo(0.5);
  });

  it('upload and finished stages fill the bar', () => {
    expect(runProgress(rowWithSpeakers('done', { stage: 'uploading', progress: 0.3 })).stage).toBe(
      'upload',
    );
    expect(runProgress(rowWithSpeakers('done', { stage: 'uploaded' })).overall).toBe(1);
  });

  it('on the server: the bar follows the server percent', () => {
    const r = runProgress(
      rowWithSpeakers('skipped', {
        stage: 'on_server',
        server: { state: 'running', progressPct: 62 },
      }),
    );
    expect(r.stage).toBe('server');
    expect(r.stagePct).toBe(62);
    expect(r.overall).toBeCloseTo(0.62);
  });

  it.each<[ServerRun | undefined]>([
    [{ state: 'running', progressPct: null }],
    [{ state: 'running', progressPct: 0 }],
    [{ state: 'running', progressPct: 0.4 }],
    [{ state: 'running', progressPct: -5 }],
    [{ state: 'running', progressPct: NaN }],
    [{ state: 'queued', progressPct: 40 }],
    [undefined],
  ])('on the server with no usable percent: no bar (%j)', (server) => {
    const r = runProgress(rowWithSpeakers('skipped', { stage: 'on_server', server }));
    expect(r.overall).toBe(0);
  });
});
