import { describe, expect, it } from 'vitest';
import { rowWithSpeakers, turnsFourSpeakers } from '../core/recordings/speakerRows.fixture';
import type { Segment } from '../core/recordings/types';
import type { PhoneOwnerHint } from '../core/upload/RecordingsApi';
import { buildCreateRequest } from './createRequest';

const OWNER: PhoneOwnerHint = { number: 2, score: 0.72, modelSha: 'a'.repeat(64) };

const row = (state: Parameters<typeof rowWithSpeakers>[0], owner?: PhoneOwnerHint | null) =>
  rowWithSpeakers(state, {
    language: 'en',
    engine: 'whisper-small',
    speakers: { engine: 'pyannote-segmentation-3.0', count: 4, names: {}, owner },
  });

describe('buildCreateRequest', () => {
  it('sends exactly startMs, endMs, text and speaker for each segment', () => {
    // A phone-only field on a segment must never reach the upload.
    const segment = { startMs: 0, endMs: 1000, text: 'Hello.', speaker: 2, embedding: [0.1] };

    const request = buildCreateRequest(
      row('done'),
      [segment as Segment],
      'Pixel 9',
      turnsFourSpeakers,
    );

    expect(request.segments).toEqual([{ startMs: 0, endMs: 1000, text: 'Hello.', speaker: 2 }]);
    expect(Object.keys(request.segments[0]).sort()).toEqual([
      'endMs',
      'speaker',
      'startMs',
      'text',
    ]);
  });

  it('sends owner as given on a done row', () => {
    const request = buildCreateRequest(row('done', OWNER), [], 'Pixel 9', turnsFourSpeakers);

    expect(request.speakers?.owner).toEqual(OWNER);
  });

  it('sends owner null when the row has none', () => {
    const absent = buildCreateRequest(row('done'), [], 'Pixel 9', turnsFourSpeakers);
    const cleared = buildCreateRequest(row('done', null), [], 'Pixel 9', turnsFourSpeakers);

    expect(absent.speakers).toHaveProperty('owner', null);
    expect(cleared.speakers).toHaveProperty('owner', null);
  });

  it('sends no speakers block for a row that is not done', () => {
    const request = buildCreateRequest(row('failed', OWNER), [], 'Pixel 9', turnsFourSpeakers);

    expect(request).not.toHaveProperty('speakers');
  });
});
