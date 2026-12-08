import type { LocalRecording, PhoneSpeakers, SpeakerTurn, SpeakersState } from './types';

const MIN = 60_000;

// A row at the queued stage whose speakers are in `state`; overrides apply to the row, speakers to its speakers.
export function rowWithSpeakers(
  state: SpeakersState,
  overrides: Partial<Omit<LocalRecording, 'speakers'>> & { speakers?: Partial<PhoneSpeakers> } = {},
): LocalRecording {
  const { speakers, ...row } = overrides;
  return {
    id: 'rec-1',
    sourceKind: 'mic',
    sourceName: 'Phone mic',
    externalId: 'ext-1',
    title: 'Team meeting',
    recordedAt: '2026-12-05T07:15:00+07:00',
    durationMs: 25 * MIN,
    audioUri: 'file:///a.m4a',
    mimeType: 'audio/mp4',
    stage: 'queued',
    progress: 0,
    audioUploaded: false,
    sendToWebhooks: true,
    createdAt: '2026-12-05T08:00:00.000Z',
    ...row,
    speakers: {
      state,
      tries: 0,
      engine: null,
      expected: null,
      count: 0,
      names: {},
      where: null,
      ...speakers,
    },
  };
}

// 12 turns over 25 minutes, speakers 1..4 numbered by first turn, with a repeat of each early on.
export const turnsFourSpeakers: SpeakerTurn[] = [
  [0, 2, 1],
  [2, 5, 2],
  [5, 7, 1],
  [7, 9, 3],
  [9, 12, 2],
  [12, 14, 4],
  [14, 16, 1],
  [16, 18, 3],
  [18, 20, 4],
  [20, 22, 2],
  [22, 24, 1],
  [24, 25, 3],
].map(([start, end, speaker]) => ({ startMs: start * MIN, endMs: end * MIN, speaker }));
