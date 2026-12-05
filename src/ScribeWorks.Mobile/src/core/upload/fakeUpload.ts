import { ApiFailure, type CreateRecordingRequest, type RecordingsApi } from './RecordingsApi';
import type { SummaryCard } from '../summary/types';
import {
  defaultUploadSettings,
  type UploadSettings,
  type UploadSettingsValue,
} from './UploadSettings';

export interface FakeRecordingsApi extends RecordingsApi {
  created: CreateRecordingRequest[];
  audio: { id: string; uri: string; mimeType: string }[];
  // The card getSummary answers with, per server id; unset ids fail like a 404.
  summaries: Map<string, SummaryCard>;
}

export function createFakeRecordingsApi(): FakeRecordingsApi {
  const known = new Map<string, string>();
  const fake: FakeRecordingsApi = {
    created: [],
    audio: [],
    summaries: new Map(),
    createRecording: async (request) => {
      const key = `${request.sourceKind}:${request.externalId}`;
      const existing = known.get(key);
      if (existing) return { id: existing, created: false };
      fake.created.push(request);
      const id = `server-${fake.created.length}`;
      known.set(key, id);
      return { id, created: true };
    },
    putAudio: async (id, uri, mimeType) => {
      fake.audio.push({ id, uri, mimeType });
    },
    me: async () => ({
      signedIn: true,
      name: 'Fake Person',
      email: 'fake@example.com',
      photoUrl: null,
      state: 'approved',
      isAdmin: false,
    }),
    getSummary: async (serverId) => {
      const card = fake.summaries.get(serverId);
      if (!card) throw new ApiFailure('client', 404, 'not_found (404)');
      return card;
    },
  };
  return fake;
}

export function createFakeUploadSettings(): UploadSettings {
  let value: UploadSettingsValue = { ...defaultUploadSettings };
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: async (patch) => {
      value = { ...value, ...patch };
      listeners.forEach((l) => l());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
}
