import {
  ApiFailure,
  type CreateRecordingRequest,
  type PhoneSpeakersRequest,
  type ReplaceTranscriptRequest,
  type RecordingsApi,
  type ServerRecordingPage,
  type SharedRecordingRow,
  type SharedRecordingsPage,
} from './RecordingsApi';
import type { SummaryCard } from '../summary/types';
import type {
  CleanupSettingsRequest,
  CleanupSettingsView,
  CleanupView,
  StartCleanupRequest,
} from '../cleanup/types';
import type {
  AddTermRequest,
  AddTermResult,
  PhoneVocabularyView,
  UpdateTermRequest,
} from '../vocabulary/types';
import {
  defaultUploadSettings,
  type UploadSettings,
  type UploadSettingsValue,
} from './UploadSettings';

export interface FakeRecordingsApi extends RecordingsApi {
  created: CreateRecordingRequest[];
  audio: { id: string; uri: string; mimeType: string }[];
  // Every putPhoneSpeakers call that reached the fake, in order.
  phoneSpeakers: { serverId: string; body: PhoneSpeakersRequest }[];
  // The next putPhoneSpeakers rejects with this once, then it is cleared.
  failPhoneSpeakersOnce: ApiFailure | null;
  // Every replaceTranscript call that reached the fake, in order.
  replacedTranscripts: { serverId: string; body: ReplaceTranscriptRequest }[];
  // The next replaceTranscript rejects with this once, then it is cleared.
  failReplaceOnce: ApiFailure | null;
  // The card getSummary answers with, per server id; unset ids fail like a 404.
  summaries: Map<string, SummaryCard>;
  // The view getCleanup and startCleanup answer with, per server id; unset ids fail like a 404.
  cleanups: Map<string, CleanupView>;
  startedCleanups: { serverId: string; request: StartCleanupRequest }[];
  // What getPhoneVocabulary answers with.
  phoneVocabulary: PhoneVocabularyView;
  addedTerms: AddTermRequest[];
  updatedTerms: { id: string; request: UpdateTermRequest }[];
  // How many other recordings getAffected finds.
  affectedIds: string[];
  cleanupSettings: CleanupSettingsView;
}

const emptyVocabulary: PhoneVocabularyView = {
  stamp: '2026-12-06T07:15:00Z',
  hotwords: [],
  counts: { all: 0, mine: 0, server: 0 },
  rows: [],
};

const fakeCleanupSettings: CleanupSettingsView = {
  autoCleanUp: true,
  openIn: 'clean',
  defaultMode: 'light',
  modes: [
    {
      id: 'verbatim',
      label: 'Verbatim',
      description: 'Every word kept. Fixes punctuation, casing and vocabulary words.',
      example: 'Um, so, so the main thing this week is, uh, the blob store for Halyard.',
    },
    {
      id: 'light',
      label: 'Light',
      description: 'Also removes fillers, repeats and false starts. Adds paragraphs.',
      example: 'The main thing this week is the blob store for Halyard.',
    },
    {
      id: 'polished',
      label: 'Polished',
      description: 'Also smooths broken sentences and grammar. Never adds facts.',
      example: "This week's main topic is the blob store for Halyard.",
    },
  ],
  rawExample: 'um so so the main thing this week is uh the blob store for hal yard',
  model: {
    state: 'working',
    label: 'qwen2.5:14b',
    address: 'ollama.internal:11434',
    canEdit: false,
  },
  privacyNote:
    "Clean-up sends the transcript's text and your vocabulary to this address. Audio is never sent.",
};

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
  tags: null,
  startedFromLockScreen: false,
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
  languages: null,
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
      languageTag: null,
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
    source: null,
    sourceTag: null,
    footerLabel: null,
    peopleLabel: null,
    peopleCount: null,
    matchNote: null,
    rows: [],
    timeline: [],
  },
  access: 'viewer',
  ownerName: sharedRow.ownerName,
  sharingLabel: null,
  sharedLabel: 'Shared 4 Dec',
  canDownloadAudio: false,
  startedFromLockScreen: false,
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
    suggestedTitle: null,
    transcriptChanged: false,
    tags: null,
  },
  webhooks: null,
  cleanup: {
    state: 'none',
    mode: null,
    defaultMode: 'light',
    openIn: 'clean',
    pillLabel: 'Not cleaned up',
    progress: null,
    banner: null,
    card: null,
    failedParts: [],
    modes: [
      { id: 'verbatim', label: 'Verbatim', description: 'Every word kept.', isDefault: false },
      { id: 'light', label: 'Light', description: 'Also removes fillers.', isDefault: true },
      { id: 'polished', label: 'Polished', description: 'Also smooths grammar.', isDefault: false },
    ],
    segments: null,
  },
  canCorrect: false,
  correctWaitLabel: null,
  transcription: {
    state: 'none',
    progressPct: null,
    queuePosition: null,
    statusLabel: null,
    errorLabel: null,
    modelLabel: null,
    whereLabel: null,
    modelNote: null,
    canRetry: false,
  },
};

export function createFakeRecordingsApi(): FakeRecordingsApi {
  const known = new Map<string, string>();
  const fake: FakeRecordingsApi = {
    created: [],
    audio: [],
    phoneSpeakers: [],
    failPhoneSpeakersOnce: null,
    replacedTranscripts: [],
    failReplaceOnce: null,
    summaries: new Map(),
    cleanups: new Map(),
    startedCleanups: [],
    phoneVocabulary: emptyVocabulary,
    addedTerms: [],
    updatedTerms: [],
    affectedIds: [],
    cleanupSettings: fakeCleanupSettings,
    createRecording: async (request) => {
      const key = `${request.sourceKind}:${request.externalId}`;
      const existing = known.get(key);
      if (existing) return { id: existing, created: false };
      fake.created.push(request);
      const id = `server-${fake.created.length}`;
      known.set(key, id);
      return { id, created: true };
    },
    putPhoneSpeakers: async (serverId, body) => {
      fake.phoneSpeakers.push({ serverId, body });
      const failure = fake.failPhoneSpeakersOnce;
      if (failure) {
        fake.failPhoneSpeakersOnce = null;
        throw failure;
      }
    },
    replaceTranscript: async (serverId, body) => {
      fake.replacedTranscripts.push({ serverId, body });
      const failure = fake.failReplaceOnce;
      if (failure) {
        fake.failReplaceOnce = null;
        throw failure;
      }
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
    listMine: async () => [],
    listShared: async () => sharedPage,
    getRecording: async (id) => {
      if (id !== sharedRow.id) throw new ApiFailure('client', 404);
      return sharedRecordingPage;
    },
    getCleanup: async (serverId) => {
      const view = fake.cleanups.get(serverId);
      if (!view) throw new ApiFailure('client', 404, 'not_found (404)');
      return view;
    },
    startCleanup: async (serverId, request = {}) => {
      const view = fake.cleanups.get(serverId);
      if (!view) throw new ApiFailure('client', 404, 'not_found (404)');
      fake.startedCleanups.push({ serverId, request });
      return view;
    },
    getPhoneVocabulary: async () => fake.phoneVocabulary,
    addTerm: async (request) => {
      fake.addedTerms.push(request);
      const result: AddTermResult = {
        term: {
          id: `term-${fake.addedTerms.length}`,
          writeAs: request.writeAs,
          heardAs: request.heardAs,
          note: request.note,
          appliedLabel: '0',
          lastAppliedLabel: '—',
          addedLabel: 'Just now · from a transcript',
          addedByLabel: 'You',
          flags: [],
          cleaningCount: request.cleanUpRecordingIds.length,
        },
        cleaningCount: request.cleanUpRecordingIds.length,
        toastLabel: `${request.writeAs} added.`,
      };
      return result;
    },
    updateTerm: async (id, request) => {
      fake.updatedTerms.push({ id, request });
      return {
        id,
        writeAs: request.writeAs,
        heardAs: request.heardAs,
        note: request.note,
        appliedLabel: '0',
        lastAppliedLabel: '—',
        addedLabel: 'Just now · typed',
        addedByLabel: 'You',
        flags: [],
        cleaningCount: 0,
      };
    },
    getAffected: async (heard) => ({
      count: fake.affectedIds.length,
      recordingIds: fake.affectedIds,
      label: `${fake.affectedIds.length} other recordings say “${heard[0] ?? ''}”`,
    }),
    getCleanupSettings: async () => fake.cleanupSettings,
    putCleanupSettings: async (patch: CleanupSettingsRequest) => {
      fake.cleanupSettings = { ...fake.cleanupSettings, ...patch };
      return fake.cleanupSettings;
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
