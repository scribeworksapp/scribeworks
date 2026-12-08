import { transcribeAccepts } from '../pipeline/Pipeline';
import type { LocalRecording, PhoneSpeakers, SpeakersSkipReason } from '../recordings/types';

// The phone gives up on speakers after this many tries (D15).
export const MAX_TRIES = 2;

// Rows the diarize stage picks up: queued like transcription, speakers not yet settled.
export function diarizeAccepts(rec: LocalRecording): boolean {
  return (
    transcribeAccepts.includes(rec.stage) &&
    (rec.speakers?.state === 'pending' || rec.speakers?.state === 'running')
  );
}

// Transcription waits for speakers; an old row with none to find goes straight on.
export function transcriptionMayStart(rec: LocalRecording): boolean {
  const state = rec.speakers?.state;
  return state === undefined || state === 'done' || state === 'skipped' || state === 'failed';
}

export function skip(s: PhoneSpeakers, reason: SpeakersSkipReason): PhoneSpeakers {
  return { ...s, state: 'skipped', where: 'server', reason };
}

// Written before any window runs, so a process kill counts as a try.
export function startTry(s: PhoneSpeakers): PhoneSpeakers {
  return { ...s, state: 'running', tries: s.tries + 1 };
}

export type AfterFailure = { next: 'retry' | 'failed'; speakers: PhoneSpeakers };

export function afterFailure(s: PhoneSpeakers, message: string): AfterFailure {
  if (s.tries < MAX_TRIES) return { next: 'retry', speakers: { ...s, error: message } };
  return { next: 'failed', speakers: { ...s, state: 'failed', where: 'server', error: message } };
}

// An abort, or a battery or heat pause, is not a failure: the try does not count.
export function afterStop(s: PhoneSpeakers, triesBefore: number): PhoneSpeakers {
  return { ...s, tries: triesBefore, state: triesBefore > 0 ? 'running' : 'pending' };
}

export function done(s: PhoneSpeakers, result: { engine: string; count: number }): PhoneSpeakers {
  const next: PhoneSpeakers = {
    ...s,
    state: 'done',
    where: 'phone',
    engine: result.engine,
    count: result.count,
  };
  delete next.error;
  delete next.reason;
  return next;
}

// A run the process was killed in: a second kill ends it.
export function onResume(s: PhoneSpeakers): PhoneSpeakers {
  if (s.state === 'running' && s.tries >= MAX_TRIES)
    return {
      ...s,
      state: 'failed',
      where: 'server',
      error: s.error ?? 'Finding speakers was interrupted twice',
    };
  return s;
}

// A person asked the phone to try again after it gave up: a fresh start, keeping what they chose (people, names).
export function retry(s: PhoneSpeakers): PhoneSpeakers {
  const next: PhoneSpeakers = {
    ...s,
    state: 'pending',
    tries: 0,
    where: null,
    engine: null,
    count: 0,
  };
  delete next.error;
  delete next.reason;
  return next;
}
