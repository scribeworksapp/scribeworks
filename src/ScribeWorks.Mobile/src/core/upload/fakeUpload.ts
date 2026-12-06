import {
  ApiFailure,
  type CreateRecordingRequest,
  type RecordingsApi,
  type ServerRecordingPage,
  type SharedRecordingRow,
  type SharedRecordingsPage,
} from './RecordingsApi';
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

// What the golden shows for someone else's recording: no phone name, no sharing label, a shared label.
const sharedRow: SharedRecordingRow = {
  id: 'shared-1',
  title: 'Voice note.m4a',
  sourceKind: 'file',
  sourceLabel: 'File',
  recordedLabel: '2 Dec 2026, 09:05',
  lengthLabel: '3:41',
  words: 540,
  phoneName: null,
  hasAudio: false,
  ownerName: 'Mia Chen',
  ownerPhotoUrl: null,
  access: 'view',
  sharingLabel: null,
  sharedLabel: '4 Dec · with you',
  summary: { kind: 'none', label: 'None' },
};

const sharedPage: SharedRecordingsPage = {
  rows: [sharedRow],
  sources: [{ kind: 'file', label: 'File', count: 1 }],
  total: 1,
  totalDurationMs: 221000,
  isEmpty: false,
  owner: 'others',
  counts: { mine: 0, sharedWithMe: 1, all: 1 },
};

// The viewer's page for the fake shared row (recording-page-viewer.json's shape).
const sharedRecordingPage: ServerRecordingPage = {
  id: sharedRow.id,
  title: sharedRow.title,
  sourceKind: 'file',
  sourceLabel: 'File',
  recordedLabel: sharedRow.recordedLabel,
  uploadedLabel: null,
  copiedLabel: null,
  transcribedLabel: null,
  lengthLabel: sharedRow.lengthLabel,
  durationMs: 221000,
  words: sharedRow.words,
  phoneName: null,
  engine: 'whisper-small',
  language: 'en',
  audioUrl: `/api/recordings/${sharedRow.id}/audio`,
  audioLabel: null,
  segments: [
    {
      index: 0,
      startMs: 0,
      endMs: 4200,
      timeLabel: '00:00:00',
      text: 'Okay, let us start.',
      speakerId: null,
    },
  ],
  speakers: {
    state: 'none',
    progressPct: null,
    statusLabel: null,
    errorLabel: null,
    foundLabel: null,
    engineLabel: null,
    fixesLabel: null,
    shortLabel: null,
    rows: [],
    timeline: [],
  },
  access: 'viewer',
  ownerName: sharedRow.ownerName,
  sharingLabel: null,
  sharedLabel: 'Shared 4 Dec',
  canDownloadAudio: false,
  summary: {
    state: 'none',
    stateLabel: 'No summary yet',
    stateDetail: null,
    partsDone: null,
    partsTotal: null,
    pollAfterMs: null,
    template: null,
    notSure: null,
    regenerating: null,
    editedLabel: null,
    madeLabel: null,
    olderTemplateVersion: false,
    error: null,
    canSetUp: false,
    overview: null,
    sections: [],
    markdown: null,
    copyText: null,
    details: null,
  },
  webhooks: null,
};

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
    listShared: async () => sharedPage,
    getRecording: async (id) => {
      if (id !== sharedRow.id) throw new ApiFailure('client', 404);
      return sharedRecordingPage;
    },
    audioSource: (id) => ({
      uri: `https://scribe.example.com/api/app/recordings/${encodeURIComponent(id)}/audio`,
      headers: { Authorization: 'Bearer fake-secret' },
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
