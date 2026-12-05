import type { CreateRecordingRequest, RecordingsApi } from './RecordingsApi';
import {
  defaultUploadSettings,
  type UploadSettings,
  type UploadSettingsValue,
} from './UploadSettings';

export interface FakeRecordingsApi extends RecordingsApi {
  created: CreateRecordingRequest[];
  audio: { id: string; uri: string; mimeType: string }[];
}

export function createFakeRecordingsApi(): FakeRecordingsApi {
  const known = new Map<string, string>();
  const fake: FakeRecordingsApi = {
    created: [],
    audio: [],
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
