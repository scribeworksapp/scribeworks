import { describe, expect, it } from 'vitest';
import type { LocalRecording, Segment } from '../core/recordings/types';
import type { Me } from '../core/upload/RecordingsApi';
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
