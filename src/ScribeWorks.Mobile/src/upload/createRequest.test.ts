import { describe, expect, it } from 'vitest';
import { rowWithSpeakers, turnsFourSpeakers } from '../core/recordings/speakerRows.fixture';
import type { Segment } from '../core/recordings/types';
import type { PhoneOwnerHint } from '../core/upload/RecordingsApi';
import { golden } from './goldenShape';
import { buildCreateRequest, buildReplaceRequest, transcriptionDetails } from './createRequest';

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

describe('transcription details', () => {
  const finished = {
    ...row('skipped'),
    languages: [{ fromMs: 0, codes: ['en'] }],
    transcription: {
      modelId: 'whisper-small',
      transcribingMs: 412000,
      heatPauses: 2,
      batteryPauses: 0,
      vocabularyHints: true,
      modelFileVersion: 'whisper-small@8f3c18b',
      appVersion: '1.14.0 (212)',
      osVersion: 'Android 16',
      finishedAt: '2026-12-05T08:29:00+07:00',
    },
  };
  const details = {
    modelFileVersion: 'whisper-small@8f3c18b',
    appVersion: '1.14.0 (212)',
    osVersion: 'Android 16',
    finishedAt: '2026-12-05T08:29:00+07:00',
    transcribingMs: 412000,
    heatPauses: 2,
    batteryPauses: 0,
    vocabularyHints: true,
  };

  it('BuildCreateRequest_IncludesTranscriptionDetails', () => {
    const request = buildCreateRequest(
      finished,
      [],
      'Pixel 9',
      undefined,
      transcriptionDetails(finished),
    );

    expect(request.transcription).toEqual(details);
  });

  it('BuildReplaceRequest_IncludesTranscriptionDetails', () => {
    const request = buildReplaceRequest(
      finished,
      [],
      'Pixel 9',
      '2026-12-05T08:30:00Z',
      undefined,
      transcriptionDetails(finished),
    );

    expect(request.transcription).toEqual(details);
  });

  it('sends only what is known for a row that stored less', () => {
    const old = { ...finished, transcription: { ...finished.transcription } };
    delete (old.transcription as Partial<typeof old.transcription>).finishedAt;
    delete (old.transcription as Partial<typeof old.transcription>).vocabularyHints;

    expect(transcriptionDetails(old)).not.toHaveProperty('finishedAt');
    expect(transcriptionDetails(old)).not.toHaveProperty('vocabularyHints');
    expect(transcriptionDetails({ ...finished, transcription: undefined })).toBeUndefined();
  });

  it('turns a run built from the C2 golden into exactly the golden', () => {
    const expected = (golden('recordings/create-request.json') as { transcription: object })
      .transcription;
    const rec = { ...finished, transcription: { modelId: 'whisper-small', ...expected } };

    expect(transcriptionDetails(rec as typeof finished)).toEqual(expected);
  });
});

describe('buildCreateRequest for a row the server transcribes', () => {
  const transcribeOn = {
    where: 'server' as const,
    model: 'local/whisper-large-v3-turbo-int8',
    modelLabel: 'Whisper large-v3-turbo · int8',
  };

  it('carries the model, no lines, no language or engine and no speakers, even with stray lines', () => {
    const rec = { ...row('done'), language: undefined, engine: undefined, transcribeOn };
    const request = buildCreateRequest(
      rec,
      [{ startMs: 0, endMs: 1, text: 'stray' }],
      'Pixel 9',
      turnsFourSpeakers,
    );
    expect(request.segments).toEqual([]);
    expect(request.transcribeOn).toEqual({ where: 'server', model: transcribeOn.model });
    expect(request).not.toHaveProperty('language');
    expect(request).not.toHaveProperty('engine');
    expect(request).not.toHaveProperty('speakers');
    expect(request).not.toHaveProperty('transcription');
  });

  it('still refuses a phone row with no language or engine', () => {
    const rec = { ...row('done'), language: undefined, engine: undefined };
    expect(() => buildCreateRequest(rec, [], 'Pixel 9')).toThrow('no language or engine');
  });
});
