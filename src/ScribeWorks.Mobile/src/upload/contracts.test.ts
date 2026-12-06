import { describe, expect, it } from 'vitest';
import type { LocalRecording, Segment } from '../core/recordings/types';
import type { Me, ServerRecordingPage, SharedRecordingsPage } from '../core/upload/RecordingsApi';
import { createFakeRecordingsApi } from '../core/upload/fakeUpload';
import { buildCreateRequest } from './createRequest';
import { golden, shapeDiff } from './goldenShape';

const segments = (golden('recordings/create-request.json') as { segments: Segment[] }).segments;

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
    const request = buildCreateRequest(recording, segments, 'Pixel 9');
    expect(shapeDiff(request, golden('recordings/create-request.json'))).toEqual([]);
    expect(request).toEqual(golden('recordings/create-request.json'));
  });

  it('buildCreateRequest: sends sendToWebhooks', () => {
    const on = buildCreateRequest(recording, segments, 'Pixel 9');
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
