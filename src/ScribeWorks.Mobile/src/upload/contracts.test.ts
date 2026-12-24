import { describe, expect, it } from 'vitest';
import type { LanguageSpan } from '../core/languages/spans';
import type { LocalRecording, Segment, SpeakerTurn } from '../core/recordings/types';
import { rowWithSpeakers, turnsFourSpeakers } from '../core/recordings/speakerRows.fixture';
import type {
  CreateRecordingRequest,
  Me,
  PhoneOwnerHint,
  ServerRecordingPage,
  SharedRecordingsPage,
  TranscriptionDetails,
} from '../core/upload/RecordingsApi';
import { createFakeRecordingsApi } from '../core/upload/fakeUpload';
import { buildCreateRequest, buildReplaceRequest } from './createRequest';
import { golden, shapeDiff } from './goldenShape';

const createGoldenBody = golden('recordings/create-request.json') as {
  segments: Segment[];
  transcription: TranscriptionDetails;
};
const segments = createGoldenBody.segments;
// D32: how the transcript was made, which the create golden carries.
const transcription = createGoldenBody.transcription;

const recording: LocalRecording = {
  id: 'local-1',
  sourceKind: 'plaud',
  sourceName: 'Plaud NotePin',
  externalId: 'plaud-1764893700',
  title: 'Plaud · 5 Dec 07:15',
  recordedAt: '2026-12-05T07:15:00+07:00',
  durationMs: 3723000,
  audioUri: 'file:///a.ogg',
  mimeType: 'audio/ogg',
  stage: 'transcribed',
  progress: 1,
  audioUploaded: false,
  language: 'en',
  engine: 'whisper-small',
  sendToWebhooks: true,
  bookmarksMs: [4200, 17500],
  startedFrom: 'lockScreen',
  createdAt: '2026-12-05T00:00:00Z',
};

describe('contracts: C1 and C3 types', () => {
  it('a request built from a LocalRecording matches the golden', () => {
    const request = buildCreateRequest(recording, segments, 'Pixel 9', undefined, transcription);
    expect(shapeDiff(request, golden('recordings/create-request.json'))).toEqual([]);
    expect(request).toEqual(golden('recordings/create-request.json'));
  });

  it('buildCreateRequest: sends sendToWebhooks', () => {
    const on = buildCreateRequest(recording, segments, 'Pixel 9', undefined, transcription);
    const off = buildCreateRequest({ ...recording, sendToWebhooks: false }, segments, 'Pixel 9');

    expect(on.sendToWebhooks).toBe(true);
    expect(off.sendToWebhooks).toBe(false);
    expect('audioFollows' in on).toBe(false);
    expect(shapeDiff(on, golden('recordings/create-request.json'))).toEqual([]);
    expect(on).toEqual(golden('recordings/create-request.json'));
  });

  it('createRequest_LockScreen_SendsStartedFrom', () => {
    const request = buildCreateRequest(recording, segments, 'Pixel 9');

    expect(request.startedFrom).toBe('lockScreen');
  });

  it('createRequest_App_OmitsStartedFrom', () => {
    const request = buildCreateRequest(
      { ...recording, startedFrom: undefined },
      segments,
      'Pixel 9',
    );

    expect('startedFrom' in request).toBe(false);
  });

  it('buildCreateRequest: leaves bookmarksMs out when the row has none', () => {
    const none = buildCreateRequest({ ...recording, bookmarksMs: undefined }, segments, 'Pixel 9');
    const empty = buildCreateRequest({ ...recording, bookmarksMs: [] }, segments, 'Pixel 9');

    expect('bookmarksMs' in none).toBe(false);
    expect('bookmarksMs' in empty).toBe(false);
  });

  it('the create response golden parses to an id', () => {
    const response = golden('recordings/create-response.json') as { id: unknown };
    expect(typeof response.id).toBe('string');
  });

  it('Me has the keys of identity/me.json and me-signed-out.json', () => {
    const approved: Me = {
      signedIn: true,
      name: 'Sam Rivera',
      email: 'sam@example.com',
      photoUrl: 'https://example.com/p',
      state: 'approved',
      isAdmin: false,
    };
    const signedOut: Me = {
      signedIn: false,
      name: null,
      email: null,
      photoUrl: null,
      state: null,
      isAdmin: false,
    };
    expect(shapeDiff(approved, golden('identity/me.json'))).toEqual([]);
    expect(shapeDiff(signedOut, golden('identity/me-signed-out.json'))).toEqual([]);
  });
});

describe('contracts: C5 speakers', () => {
  const speakersGolden = golden('recordings/create-request-speakers.json') as {
    segments: Segment[];
    speakers: { turns: SpeakerTurn[]; owner: PhoneOwnerHint };
  };
  const doneRow = (state: Parameters<typeof rowWithSpeakers>[0] = 'done') => ({
    ...rowWithSpeakers(state, {
      ...recording,
      speakers: {
        engine: 'pyannote-segmentation-3.0',
        count: 4,
        names: { 1: 'Lena Fischer', 3: 'Mara Okafor' },
        owner: speakersGolden.speakers.owner,
      },
    }),
  });

  it('speakers golden: a done row with owner equals create-request-speakers.json', () => {
    const request = buildCreateRequest(
      doneRow(),
      speakersGolden.segments,
      'Pixel 9',
      speakersGolden.speakers.turns,
    );
    expect(shapeDiff(request, speakersGolden)).toEqual([]);
    expect(request).toEqual(speakersGolden);
  });

  it('speakers golden: sends null for a segment with no speaker and the turns as given', () => {
    const request = buildCreateRequest(
      doneRow(),
      [{ startMs: 0, endMs: 1, text: 'hi' }],
      'Pixel 9',
      turnsFourSpeakers,
    );
    expect(request.segments[0]).toEqual({ startMs: 0, endMs: 1, text: 'hi', speaker: null });
    expect(request.speakers?.turns).toEqual(turnsFourSpeakers);
    expect(request.speakers?.expected).toBeNull();
  });

  it('speakers golden: refuses a done row without turns', () => {
    expect(() => buildCreateRequest(doneRow(), segments, 'Pixel 9')).toThrow(/turns/);
  });

  it.each(['pending', 'running', 'skipped', 'failed'] as const)(
    'no speakers block for a %s row',
    (state) => {
      const request = buildCreateRequest(
        doneRow(state),
        speakersGolden.segments,
        'Pixel 9',
        turnsFourSpeakers,
        transcription,
      );
      expect('speakers' in request).toBe(false);
      expect(request.segments.every((s) => !('speaker' in s))).toBe(true);
      expect(request).toEqual(golden('recordings/create-request.json'));
    },
  );
});

describe('contracts: K6 and K7 languages', () => {
  const createGolden = golden('recordings/create-request-languages.json') as {
    segments: Segment[];
    languages: LanguageSpan[];
  };
  const replaceGolden = golden('recordings/replace-transcript-request.json') as {
    segments: Segment[];
    languages: LanguageSpan[];
    speakers: { turns: SpeakerTurn[] };
    transcription: TranscriptionDetails;
  };

  it('the create body equals create-request-languages.json', () => {
    const request = buildCreateRequest(
      {
        ...recording,
        externalId: 'plaud-1764893701',
        title: 'Plaud · 5 Dec 07:16',
        languages: createGolden.languages,
      },
      createGolden.segments,
      'Pixel 9',
    );
    expect(shapeDiff(request, createGolden)).toEqual([]);
    expect(request).toEqual(createGolden);
  });

  it('the replace body equals replace-transcript-request.json', () => {
    const row = rowWithSpeakers('done', {
      ...recording,
      languages: replaceGolden.languages,
      speakers: {
        engine: 'pyannote-segmentation-3.0',
        count: 2,
        names: { 1: 'Lena Fischer' },
      },
    });
    const request = buildReplaceRequest(
      row,
      replaceGolden.segments,
      'Pixel 9',
      '2026-12-05T09:40:00+07:00',
      replaceGolden.speakers.turns,
      replaceGolden.transcription,
    );
    expect(shapeDiff(request, replaceGolden)).toEqual([]);
    expect(request).toEqual(replaceGolden);
  });

  it('leaves the transcription block out when the phone has none', () => {
    const create = buildCreateRequest(recording, segments, 'Pixel 9');
    expect('transcription' in create).toBe(false);
    const replace = buildReplaceRequest(
      { ...recording, languages: replaceGolden.languages },
      replaceGolden.segments,
      'Pixel 9',
      '2026-12-05T09:40:00+07:00',
    );
    expect('transcription' in replace).toBe(false);
  });

  it('TranscriptionDetails has exactly the keys of both goldens', () => {
    const every: Required<TranscriptionDetails> = {
      modelFileVersion: 'v',
      appVersion: 'v',
      osVersion: 'v',
      finishedAt: 'v',
      transcribingMs: 1,
      heatPauses: 1,
      batteryPauses: 1,
      vocabularyHints: true,
    };
    expect(shapeDiff(every, createGoldenBody.transcription)).toEqual([]);
    expect(shapeDiff(every, replaceGolden.transcription)).toEqual([]);
  });

  it('a row without spans or line languages builds the body it always did', () => {
    const request = buildCreateRequest(recording, segments, 'Pixel 9');
    expect('languages' in request).toBe(false);
    expect(request.segments.every((s) => !('language' in s))).toBe(true);
  });

  it('leaves out a span that starts after the recording ends, in a create and a replace', () => {
    const spans: LanguageSpan[] = [
      { fromMs: 0, codes: ['en', 'th'] },
      { fromMs: recording.durationMs, codes: ['en'] },
      { fromMs: recording.durationMs + 1, codes: ['th'] },
    ];
    const row = { ...recording, languages: spans };
    const create = buildCreateRequest(row, segments, 'Pixel 9');
    const replace = buildReplaceRequest(row, segments, 'Pixel 9', '2026-12-05T09:40:00+07:00');
    const kept = spans.slice(0, 2);
    expect(create.languages).toEqual(kept);
    expect(replace.languages).toEqual(kept);
  });
});

describe('contracts: C4 types', () => {
  it('the recordings page golden parses into the shared list type', () => {
    const page = golden('recordings/recordings-page.json') as SharedRecordingsPage;

    expect(page.rows.map((r) => r.access)).toEqual(['view', 'owner', 'owner']);
    expect(page.counts.sharedWithMe).toBe(1);
    expect(page.owner).toBe('all');
  });

  it('the viewer page golden parses into the recording page type', () => {
    const page = golden('recordings/recording-page-viewer.json') as ServerRecordingPage;

    expect(page.access).toBe('viewer');
    expect(page.uploadedLabel).toBeNull();
    expect(page.phoneName).toBeNull();
    expect(page.canDownloadAudio).toBe(false);
    expect(typeof page.segments[0].timeLabel).toBe('string');
  });

  it('the fake shared list and page keep the golden key sets', async () => {
    const api = createFakeRecordingsApi();

    expect(shapeDiff(await api.listShared(), golden('recordings/recordings-page.json'))).toEqual(
      [],
    );
    expect(
      shapeDiff(
        await api.getRecording('shared-1'),
        golden('recordings/recording-page-viewer.json'),
      ),
    ).toEqual([]);
  });
});

describe('contracts: server transcription (K3, K5)', () => {
  const states = ['running', 'queued', 'failed', 'done'] as const;

  it.each(states)('the %s page golden parses with its transcription block', (state) => {
    const page = golden(`recordings/recording-page-server-${state}.json`) as ServerRecordingPage;
    expect(page.transcription?.state).toBe(state);
    expect(
      shapeDiff(
        page.transcription,
        (golden('recordings/recording-page.json') as ServerRecordingPage).transcription,
      ),
    ).toEqual([]);
  });

  it('every page golden carries the transcription block, none for a phone transcript', () => {
    const page = golden('recordings/recording-page.json') as ServerRecordingPage;
    expect(page.transcription?.state).toBe('none');
  });

  it('a server create request has the golden shape', () => {
    const request: CreateRecordingRequest = {
      sourceKind: 'mic',
      sourceName: 'Phone mic',
      externalId: 'mic-1764893701',
      title: '1:1 with Mara',
      recordedAt: '2026-12-05T07:15:00+07:00',
      durationMs: 3723000,
      phoneName: 'Pixel 9',
      startedFrom: 'lockScreen',
      segments: [],
      transcribeOn: { where: 'server', model: 'local/whisper-large-v3-turbo-int8' },
      sendToWebhooks: true,
    };
    const expected = golden('recordings/create-request-server.json') as Record<string, unknown>;
    // The golden spells out the three fields the phone leaves out as null.
    const { language, engine, bookmarksMs, ...rest } = expected;
    expect([language, engine, bookmarksMs]).toEqual([null, null, null]);
    expect(request).toEqual(rest);
  });
});
