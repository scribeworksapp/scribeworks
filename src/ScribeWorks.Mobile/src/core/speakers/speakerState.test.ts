import { describe, expect, it } from 'vitest';
import { rowWithSpeakers } from '../recordings/speakerRows.fixture';
import type { LocalRecording, PhoneSpeakers, SpeakersState } from '../recordings/types';
import {
  afterFailure,
  afterStop,
  diarizeAccepts,
  done,
  onResume,
  retry,
  skip,
  startTry,
  transcriptionMayStart,
} from './speakerState';

const states: SpeakersState[] = ['pending', 'running', 'done', 'skipped', 'failed'];
const speakersOf = (state: SpeakersState, over: Partial<PhoneSpeakers> = {}) =>
  rowWithSpeakers(state, { speakers: over }).speakers!;

describe('speaker state', () => {
  it('diarizeAccepts takes queued and paused rows whose speakers are pending or running', () => {
    for (const state of states)
      expect(diarizeAccepts(rowWithSpeakers(state))).toBe(
        state === 'pending' || state === 'running',
      );
    for (const stage of ['queued', 'paused_battery', 'paused_hot'] as const)
      expect(diarizeAccepts(rowWithSpeakers('pending', { stage }))).toBe(true);
    for (const stage of ['copying', 'transcribing', 'transcribed', 'uploading', 'failed'] as const)
      expect(diarizeAccepts(rowWithSpeakers('pending', { stage }))).toBe(false);
  });

  it('diarizeAccepts is false for an old row with no speakers', () => {
    const old: LocalRecording = { ...rowWithSpeakers('pending') };
    delete old.speakers;
    expect(diarizeAccepts(old)).toBe(false);
  });

  it('transcriptionMayStart waits for pending and running only', () => {
    for (const state of states)
      expect(transcriptionMayStart(rowWithSpeakers(state))).toBe(
        state !== 'pending' && state !== 'running',
      );
    const old: LocalRecording = { ...rowWithSpeakers('pending') };
    delete old.speakers;
    expect(transcriptionMayStart(old)).toBe(true);
  });

  it('skip hands the recording to the server for each reason and keeps the tries', () => {
    for (const reason of ['off', 'no_models', 'unavailable', 'too_slow'] as const)
      expect(skip(speakersOf('pending', { tries: 1 }), reason)).toMatchObject({
        state: 'skipped',
        where: 'server',
        reason,
        tries: 1,
      });
  });

  it('startTry runs and counts the try', () => {
    expect(startTry(speakersOf('pending'))).toMatchObject({ state: 'running', tries: 1 });
    expect(startTry(speakersOf('running', { tries: 1 }))).toMatchObject({
      state: 'running',
      tries: 2,
    });
  });

  it('the first failure gives retry and the second gives failed on the server', () => {
    const first = afterFailure(startTry(speakersOf('pending')), 'boom');
    expect(first.next).toBe('retry');
    expect(first.speakers).toMatchObject({ state: 'running', tries: 1, error: 'boom' });

    const second = afterFailure(startTry(first.speakers), 'again');
    expect(second.next).toBe('failed');
    expect(second.speakers).toMatchObject({
      state: 'failed',
      tries: 2,
      where: 'server',
      error: 'again',
    });
  });

  it('a stop restores the tries and is not a failure', () => {
    const running = startTry(speakersOf('pending'));
    expect(afterStop(running, 0)).toMatchObject({ state: 'pending', tries: 0 });
    const second = startTry(speakersOf('running', { tries: 1 }));
    expect(afterStop(second, 1)).toMatchObject({ state: 'running', tries: 1 });
  });

  it('done records the engine and count from the phone and clears an earlier error', () => {
    const result = done(speakersOf('running', { tries: 1, error: 'boom' }), {
      engine: 'phone:pyannote-segmentation-3.0',
      count: 4,
    });
    expect(result).toMatchObject({
      state: 'done',
      where: 'phone',
      engine: 'phone:pyannote-segmentation-3.0',
      count: 4,
    });
    expect(result.error).toBeUndefined();
  });

  it('onResume of running at tries 2 gives failed; fewer tries stays running', () => {
    expect(onResume(speakersOf('running', { tries: 2 }))).toMatchObject({
      state: 'failed',
      where: 'server',
    });
    const one = speakersOf('running', { tries: 1 });
    expect(onResume(one)).toEqual(one);
    const pending = speakersOf('pending');
    expect(onResume(pending)).toEqual(pending);
  });

  it('retry starts over: pending, no tries, nowhere, error and reason cleared, people kept', () => {
    const failed = speakersOf('failed', {
      tries: 2,
      where: 'server',
      error: 'out of memory',
      expected: 3,
      names: { 1: 'Ann' },
    });
    expect(retry(failed)).toEqual({
      state: 'pending',
      tries: 0,
      engine: null,
      expected: 3,
      count: 0,
      names: { 1: 'Ann' },
      where: null,
    });
    const skipped = speakersOf('skipped', { where: 'server', reason: 'no_models' });
    expect(retry(skipped)).not.toHaveProperty('reason');
    expect(retry(skipped).state).toBe('pending');
  });
});
