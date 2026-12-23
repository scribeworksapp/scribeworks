// The seed helpers and the screens the area files' scenarios use: the C6 core fakes seeded with what the mock-ups show.
// Frozen after wave 0: a task that needs a new seed writes it in its own area file.
import { createElement } from 'react';
import type { Services } from '../src/services/Services';
import type { NearbyDevice } from '../src/core/devices/NearbyDevicesStore';
import { createFakeNearbyDevicesStore } from '../src/core/devices/fakeNearbyDevicesStore';
import type {
  DeviceSource,
  DeviceSourcesRegistry,
  DiscoveredDevice,
} from '../src/core/sources/DeviceSource';
import {
  createFakeDeviceDiscovery,
  createFakeDeviceSources,
} from '../src/core/sources/fakeDeviceSources';
import { createFakeAuthHeaderSource } from '../src/auth/fakeAuthHeaderSource';
import { createFakeAccountApi } from '../src/core/account/fakeAccountApi';
import { createFakeCardPermission } from '../src/core/recorder/fakeCardPermission';
import { createFakeLockStartSetup } from '../src/core/recorder/fakeLockStartSetup';
import { createFakeMicSource, type FakeMicSource } from '../src/core/recorder/fakeMicSource';
import { createMemoryRepo } from '../src/core/recordings/memoryRepo';
import type { NewRecording } from '../src/core/recordings/RecordingsRepo';
import type { PipelineStage } from '../src/core/recordings/types';
import { createFakeSpeakersApi } from '../src/core/speakers/fakeSpeakersApi';
import type { RecordingSpeakers } from '../src/core/speakers/SpeakersApi';
import doneGolden from '../../contracts/speakers/recording-page-speakers.json';
import needsAudioGolden from '../../contracts/speakers/recording-page-needs-audio.json';
import { createFakeWebhooksApi } from '../src/core/webhooks/fakeWebhooksApi';
import type { SummaryCard } from '../src/core/summary/types';
import type { CleanupView } from '../src/core/cleanup/types';
import type { PhoneVocabularyView } from '../src/core/vocabulary/types';
import { createFakeVocabularyStore } from '../src/core/vocabulary/fakeVocabularyStore';
import cleanupReadyGolden from '../../contracts/cleanup/cleanup-ready.json';
import phoneVocabularyGolden from '../../contracts/vocabulary/phone.json';
import { createFakeRecordingsApi } from '../src/core/upload/fakeUpload';
import noSummaryGolden from '../../contracts/summaries/summary-card-none.json';
import readyOwnersGolden from '../../contracts/summaries/summary-card-ready-owners.json';
import runningGolden from '../../contracts/summaries/summary-card-running.json';
import type { LanguageList } from '../src/core/languages/list';
import { createFakeHeadStartSettings } from '../src/core/headStart/fakeHeadStartSettings';
import { createFakeModelStore } from '../src/core/transcribe/fakeTranscribe';
import { createFakeAiApi } from '../src/core/ai/fakeAiApi';
import { createFakeSessionStore } from '../src/core/session/fakeSessionStore';
import { PlaudConnectScreen } from '../src/screens/plaud/PlaudConnectScreen';
import { PlaudDeviceScreen } from '../src/screens/plaud/PlaudDeviceScreen';
import { RecordingScreen } from '../src/screens/recording/RecordingScreen';
import { SharedRecordingScreen } from '../src/screens/sharedRecording/SharedRecordingScreen';
import { RecordScreen } from '../src/screens/record/RecordScreen';
import { RecordingsScreen } from '../src/screens/home/RecordingsScreen';
import { WriteAsSheet } from '../src/screens/recording/cleanup/WriteAsSheet';
import { ButtonsScreen } from '../src/screens/settings/ButtonsScreen';
import { LockStartScreen } from '../src/screens/settings/LockStartScreen';
import type { PhoneMaker } from '../src/core/recorder/phoneShortcuts';
import { VocabularyScreen } from '../src/screens/settings/VocabularyScreen';
import { GroupScreen } from '../src/screens/settings/GroupScreen';
import { SettingsScreen } from '../src/screens/settings/SettingsScreen';
import { SharedScreen } from '../src/screens/shared/SharedScreen';
import { SignInScreen } from '../src/screens/signIn/SignInScreen';
import { SourcesScreen } from '../src/screens/sources/SourcesScreen';
import { harness } from './harnessState';
import {
  createFakeTranscriptionApi,
  fakeOptions,
  fakeOptionsOff,
} from '../src/core/transcription/fakeTranscriptionApi';
import { createFakeServerTranscriptionSettings } from '../src/core/transcription/fakeServerTranscriptionSettings';
import { createTranscriptionOptionsStore } from '../src/core/transcription/TranscriptionOptionsStore';

export const mockupsDay = '2026-12-05';
export const row = (
  title: string,
  sourceKind: NewRecording['sourceKind'],
  sourceName: string,
  recordedAt: string,
  durationMs: number,
  externalId: string,
): NewRecording => ({
  title,
  sourceKind,
  sourceName,
  recordedAt,
  durationMs,
  externalId,
  audioUri: null,
  mimeType: 'audio/mp4',
});

export async function seedHome(): Promise<Partial<Services>> {
  let n = 0;
  const repo = createMemoryRepo({
    now: () => `${mockupsDay}T10:48:00+07:00`,
    newId: () => `rec-${++n}`,
  });
  const put = async (
    input: NewRecording,
    stage: PipelineStage,
    extra: { progress?: number; error?: { stage: string; message: string } } = {},
  ) => {
    const { recording } = await repo.add(input);
    await repo.update(recording.id, { stage, ...extra });
  };
  await put(
    row(
      'Design review: onboarding',
      'plaud',
      'Recorder',
      `${mockupsDay}T10:02:00+07:00`,
      2538000,
      'a',
    ),
    'transcribing',
    { progress: 0.63 },
  );
  await put(
    row(
      'Voice note: contractor list',
      'mic',
      'Phone mic',
      `${mockupsDay}T08:41:00+07:00`,
      192000,
      'b',
    ),
    'uploading',
  );
  await put(
    row(
      'Recorder · 5 Dec 07:15',
      'plaud',
      'Recorder',
      `${mockupsDay}T07:15:00+07:00`,
      1084000,
      'c',
    ),
    'queued',
  );
  await put(
    row('Call with the builder', 'file', 'WhatsApp', '2026-12-02T12:44:00+07:00', 764000, 'd'),
    'failed',
    { error: { stage: 'upload', message: 'Server unreachable' } },
  );
  await put(
    row(
      'Candidate interview, backend',
      'plaud',
      'Recorder',
      '2026-12-03T09:00:00+07:00',
      3520000,
      'e',
    ),
    'uploaded',
  );
  await put(
    row(
      'Lecture 6: Consensus and Raft',
      'file',
      'Files',
      '2026-12-02T09:00:00+07:00',
      4865000,
      'f',
    ),
    'uploaded',
  );
  const device: NearbyDevice = {
    sourceKind: 'plaud',
    id: 'p1',
    name: 'Voice recorder',
    batteryPct: 64,
    newCount: 3,
    state: 'copying',
    progress: 0.33,
  };
  return { repo, nearbyDevices: createFakeNearbyDevicesStore([device]) };
}

// SCR-558 P11 and P13: the lock-screen start setup page, ready on both platforms (mic allowed, cards on).
// SCR-559 P15 to P18 reuse it with the Record entry (Android), the maker and the Action button.
export function seedLockStart(
  platform: 'android' | 'ios',
  extra: {
    tileAdded?: boolean;
    recordEntry?: boolean;
    maker?: PhoneMaker;
    actionButton?: boolean;
  } = {},
) {
  const android = platform === 'android';
  return async (): Promise<Partial<Services>> => ({
    lockStart: createFakeLockStartSetup({
      enabled: true,
      supported: true,
      tileAdded: android ? (extra.tileAdded ?? false) : null,
      recordEntry: android ? (extra.recordEntry ?? false) : null,
      mic: 'allowed',
      cards: true,
      platform,
      maker: extra.maker ?? 'other',
      actionButton: android ? null : (extra.actionButton ?? null),
    }),
  });
}

// SCR-558 P14: one phone-mic row that was started from the lock screen, so its row carries the tag.
export async function seedLockScreenTag(): Promise<Partial<Services>> {
  let n = 0;
  const repo = createMemoryRepo({
    now: () => `${mockupsDay}T10:48:00+07:00`,
    newId: () => `rec-${++n}`,
  });
  const { recording } = await repo.add({
    ...row(
      'Voice note: contractor list',
      'mic',
      'Phone mic',
      `${mockupsDay}T08:41:00+07:00`,
      192000,
      'b',
    ),
    startedFrom: 'lockScreen',
  });
  await repo.update(recording.id, { stage: 'uploaded' });
  return { repo };
}

export const transcript: [number, string][] = [
  [684, 'The numbers from last week say about a third never finish the second screen.'],
  [692, "I think it's the permissions prompt. We ask for the microphone before we've said why."],
  [707, 'Could we move it to when they first press record?'],
  [712, 'Yes, and show one line of why above the button.'],
  [721, 'What about people who only import files? They never need the mic.'],
  [728, "Then they never see the prompt at all. That's the point."],
  [735, 'Fine. Second thing: the empty state on the web still says Notes.'],
  [742, "That's left over from the template. It should say Recordings."],
];

export async function seedRecording(): Promise<Partial<Services>> {
  const repo = createMemoryRepo({ newId: () => 'r1' });
  const { recording } = await repo.add({
    ...row(
      'Design review: onboarding',
      'plaud',
      'Voice recorder',
      `${mockupsDay}T10:02:00+07:00`,
      2538000,
      'a',
    ),
    audioUri: 'file:///harness/a.m4a',
  });
  await repo.update(recording.id, { stage: 'uploaded', words: 4210, language: 'en' });
  await repo.appendSegments(
    recording.id,
    transcript.map(([start, text], i) => ({
      startMs: start * 1000,
      endMs: (transcript[i + 1]?.[0] ?? start + 8) * 1000,
      text,
    })),
  );
  harness.params = { id: recording.id };
  harness.player = { playing: true, currentTime: 707 };
  return { repo };
}

// A server copy with no summary yet: the server answers the card in state none, so the screen opens on the transcript.
export function apiWithNoSummary(serverId: string) {
  const api = createFakeRecordingsApi();
  api.summaries.set(serverId, noSummaryGolden as SummaryCard);
  return api;
}

// A recording with a server copy, whose speakers the fake serves as the golden K2 view.
export async function seedSpeakersRecording(
  golden: RecordingSpeakers,
  local: { audio: boolean; uploaded: boolean; title: string; sourceName: string },
  playedSeconds: number,
): Promise<Partial<Services>> {
  const repo = createMemoryRepo({ newId: () => 'r1' });
  const { recording } = await repo.add({
    ...row(local.title, 'mic', local.sourceName, `${mockupsDay}T10:00:00+07:00`, 1915000, 'a'),
    audioUri: local.audio ? 'file:///harness/a.m4a' : null,
  });
  await repo.update(recording.id, {
    stage: 'uploaded',
    serverId: 'server-1',
    audioUploaded: local.uploaded,
  });
  await repo.appendSegments(
    recording.id,
    golden.segments.map((s) => ({ startMs: s.startMs, endMs: s.endMs, text: s.text })),
  );
  const speakers = createFakeSpeakersApi();
  speakers.get = async () => ({
    speakers: golden.speakers,
    segments: golden.segments,
    audioUrl: golden.audioUrl ?? 'https://scribe.example.com/api/recordings/server-1/audio',
  });
  harness.params = { id: recording.id };
  harness.player = { playing: true, currentTime: playedSeconds };
  return { repo, speakers, api: apiWithNoSummary('server-1') };
}

// P10: the done golden, playing the line at 14:52.
export const seedSpeakersDone = () =>
  seedSpeakersRecording(
    doneGolden as RecordingSpeakers,
    { audio: true, uploaded: true, title: 'Weekly planning', sourceName: 'Voice recorder' },
    892,
  );

// SCR-545: the P10 recording with its clean text on show. The clean lines belong to the speaker lines by index; a
// filler is gone from one, a vocabulary fix is underlined in another, and a paragraph starts inside two turns.
export async function seedSpeakersClean(): Promise<Partial<Services>> {
  const seeded = await seedSpeakersDone();
  const golden = doneGolden as RecordingSpeakers;
  const wording: Record<number, string> = {
    7: 'About a third never finish the second screen.',
    12: "I can write that. Send me the screen and I'll have two options by Friday.",
  };
  const view: CleanupView = {
    ...cleanup,
    segments: golden.segments.map((line) => {
      const text = wording[line.index] ?? line.text;
      const fixed = line.index === 16 ? text.indexOf('Markdown') : -1;
      return {
        index: line.index,
        startMs: line.startMs,
        timeLabel: line.timeLabel,
        text,
        paragraphStart: [9, 11, 17].includes(line.index),
        keptRaw: false,
        fixes:
          fixed >= 0
            ? [
                {
                  start: fixed,
                  end: fixed + 'Markdown'.length,
                  heardAs: 'mark down',
                  writeAs: 'Markdown',
                  listLabel: 'Your vocabulary',
                },
              ]
            : [],
      };
    }),
  };
  const api = apiWithNoSummary('server-1');
  api.cleanups.set('server-1', view);
  return { ...seeded, api };
}

// P13: the audio stayed on the phone, so the server has no speakers.
export const seedNeedsAudio = () =>
  seedSpeakersRecording(
    needsAudioGolden as RecordingSpeakers,
    { audio: true, uploaded: false, title: '1:1 with Sam', sourceName: 'Phone mic' },
    0,
  );

export async function seedSignedIn(): Promise<Partial<Services>> {
  const session = createFakeSessionStore({
    serverUrl: 'https://scribe.example.com',
    secret: 'swd_harness',
    deviceId: 'd1',
    me: {
      signedIn: true,
      name: 'Priya Shah',
      email: 'priya@example.com',
      photoUrl: null,
      state: 'approved',
      isAdmin: false,
    },
  });
  // The account client reads the session it is given, so it is built over this one, not the base set's signed-out one.
  const authHeaders = createFakeAuthHeaderSource(session);
  return { session, authHeaders, account: createFakeAccountApi(session, authHeaders) };
}

// Server transcription (SCR-1557): a signed-in person, what the server offers them, and their own switch.
async function seedServerTranscription(offered: boolean, on: boolean): Promise<Partial<Services>> {
  const base = await seedSignedIn();
  const transcriptionApi = createFakeTranscriptionApi(offered ? fakeOptions : fakeOptionsOff);
  const transcriptionOptions = createTranscriptionOptionsStore(transcriptionApi, base.session!);
  await transcriptionOptions.refresh();
  return {
    ...base,
    transcriptionApi,
    transcriptionOptions,
    serverTranscriptionSettings: createFakeServerTranscriptionSettings({ on }),
  };
}
export const seedServerTranscriptionOff = () => seedServerTranscription(false, false);
export const seedServerTranscriptionOn = () => seedServerTranscription(true, true);

const serverRun = {
  where: 'server' as const,
  model: 'local/whisper-large-v3-turbo-int8',
  modelLabel: 'Whisper large-v3-turbo · int8',
};

// The home list plus one recording the server is transcribing.
export async function seedServerRecordings(): Promise<Partial<Services>> {
  const services = await seedHome();
  const { recording } = await services.repo!.add({
    ...row(
      'Standup, server run',
      'mic',
      'Phone mic',
      `${mockupsDay}T10:40:00+07:00`,
      600000,
      'srv',
    ),
    transcribeOn: serverRun,
  });
  await services.repo!.update(recording.id, {
    stage: 'on_server',
    server: { state: 'running', progressPct: 42 },
  });
  return services;
}

// A recording page for a row the server transcribes.
export async function seedServerRecordingPage(): Promise<Partial<Services>> {
  const services = await seedRecording();
  const [rec] = await services.repo!.list();
  await services.repo!.update(rec.id, {
    transcribeOn: serverRun,
    stage: 'on_server',
    server: { state: 'running', progressPct: 42 },
  });
  return services;
}

// The record screen follows the recorder's status (C3): the scenario plays a recording on the fake mic. The meter
// takes a bar for each status the screen sees, so the screen shows the same bars every run.
let recordMic: FakeMicSource;

export function seedRecord(cardsEnabled: boolean) {
  return async (): Promise<Partial<Services>> => {
    recordMic = createFakeMicSource();
    return { mic: recordMic, cardPermission: createFakeCardPermission(cardsEnabled) };
  };
}

export async function driveMeter(endMs: number): Promise<void> {
  const frame = () => new Promise((resolve) => setTimeout(resolve, 30));
  await frame();
  document.querySelector<HTMLElement>('[aria-label="Record"]')?.click();
  await frame();
  const steps = 13;
  for (let i = 0; i < steps; i++) {
    recordMic.setStatus({
      phase: 'recording',
      id: 'harness',
      elapsedMs: endMs - (steps - i) * 100,
      meteringDb: -60 + 45 * Math.abs(Math.sin(i / 3)) * (0.6 + 0.4 * Math.cos(i)),
      bookmarkCount: 0,
    });
    await frame();
  }
  recordMic.setStatus({
    phase: 'recording',
    id: 'harness',
    elapsedMs: endMs,
    meteringDb: null,
    bookmarkCount: 0,
  });
  // One tick of the screen (200 ms) and the banner check settle.
  await new Promise((resolve) => setTimeout(resolve, 400));
}

export const plaudNote: DiscoveredDevice = {
  sourceKind: 'plaud',
  id: 'p1',
  name: 'Voice recorder',
  protocolVersion: 20,
  serial: '8810B30280253374',
  firmware: '1.7',
};

// P5 lists the paired recorder under Connected, as the mock-up does.
export async function seedPairedDevice(): Promise<Partial<Services>> {
  const deviceSources = createFakeDeviceSources();
  deviceSources.add(plaudNote);
  return { deviceSources };
}

export async function seedConnect(): Promise<Partial<Services>> {
  return { deviceDiscovery: createFakeDeviceDiscovery([plaudNote]) };
}

// P1 shows the mock-up's sample server typed in, so the button is at full strength.
export async function typeServer(): Promise<void> {
  const input = document.querySelector<HTMLInputElement>('[data-testid="sign-in-server-input"]');
  if (!input) return;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setValue.call(input, 'scribe.example.com');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 30));
}

// P7 shows the device already picked: the steps below "Find it" only exist once a device is chosen.
export async function pickFoundDevice(): Promise<void> {
  const frame = () => new Promise((resolve) => setTimeout(resolve, 30));
  await frame();
  document.querySelector<HTMLElement>('[data-testid="found-p1"]')?.click();
  await frame();
}

// Opens P2's search and types a query.
export async function searchForCall(): Promise<void> {
  const frame = () => new Promise((resolve) => setTimeout(resolve, 30));
  await frame();
  document.querySelector<HTMLElement>('[data-testid="search-open"]')?.click();
  await frame();
  const input = document.querySelector<HTMLInputElement>('[data-testid="search-input"]');
  if (!input) return;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setValue.call(input, 'call');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await frame();
}

export const item = (
  externalId: string,
  recordedAt: string,
  durationMs: number,
  mb: number,
  copied = false,
) => ({
  externalId,
  recordedAt,
  durationMs,
  sizeBytes: mb * 1_000_000,
  copied,
});

export async function seedDevice(): Promise<Partial<Services>> {
  const real = createFakeDeviceSources();
  const base = real.add(plaudNote);
  await base.unlock({ email: 'joel@example.com', password: 'x' });
  const patched: DeviceSource = {
    ...base,
    info: async () => ({ batteryPct: 64, storageUsedPct: 18, firmware: '1.7' }),
    list: async () => [
      item('1', '2026-12-05T10:02:00+07:00', 2538000, 19.4),
      item('2', '2026-12-05T07:15:00+07:00', 1084000, 8.3),
      item('3', '2026-12-04T16:40:00+07:00', 411000, 3.1),
      item('4', '2026-12-04T14:00:00+07:00', 3520000, 26.4, true),
      item('5', '2026-12-03T10:00:00+07:00', 1915000, 14.4, true),
    ],
  };
  const deviceSources: DeviceSourcesRegistry = {
    ...real,
    list: () => [patched],
    get: (id) => (id === plaudNote.id ? patched : undefined),
  };
  harness.params = { id: plaudNote.id };
  const device: NearbyDevice = {
    sourceKind: 'plaud',
    id: plaudNote.id,
    name: plaudNote.name,
    batteryPct: 64,
    newCount: 3,
    state: 'copying',
    progress: 0.38,
  };
  return { deviceSources, nearbyDevices: createFakeNearbyDevicesStore([device]) };
}

// P10: the Settings page with the person's webhooks (two on, one failing) and two server webhooks.
export async function seedSettingsWithWebhooks(): Promise<Partial<Services>> {
  const webhooks = createFakeWebhooksApi();
  webhooks.summaryValue = { ...webhooks.summaryValue, mineOn: 2, mineFailing: 1, serverCount: 2 };
  return { ...(await seedSignedIn()), webhooks };
}

// P11: an uploaded recording with "Send to webhooks" off, so the menu's hint names the counts.
export async function seedKeepOut(): Promise<Partial<Services>> {
  const repo = createMemoryRepo({ newId: () => 'r1' });
  const { recording } = await repo.add({
    ...row('1:1 with Sam', 'mic', 'Phone mic', '2026-12-03T17:20:00+07:00', 1865000, 'sam'),
    audioUri: 'file:///harness/sam.m4a',
  });
  await repo.update(recording.id, {
    stage: 'uploaded',
    serverId: 'srv-1',
    sendToWebhooks: false,
  });
  await repo.appendSegments(recording.id, [
    { startMs: 48000, endMs: 72000, text: 'How are you finding the new team so far?' },
    {
      startMs: 72000,
      endMs: 85000,
      text: 'Mostly good. I want to talk about the on-call rota, though.',
    },
    { startMs: 85000, endMs: 93000, text: "Sure. What's not working?" },
  ]);
  harness.params = { id: recording.id };
  harness.player = { playing: false, currentTime: 72 };
  const webhooks = createFakeWebhooksApi();
  webhooks.summaryValue = { ...webhooks.summaryValue, mineOn: 2, serverCount: 2 };
  return { repo, webhooks, api: apiWithNoSummary('srv-1') };
}

// SCR-4. The phone's synced vocabulary (the C-V7 golden: 64 words), synced two minutes ago by the phone's clock.
export const seedVocabulary = () =>
  createFakeVocabularyStore({
    ...(phoneVocabularyGolden as PhoneVocabularyView),
    syncedAt: new Date(Date.now() - 2 * 60000 - 5000).toISOString(),
  });

// P10 and P11: signed in, with the vocabulary synced.
export async function seedSignedInWithVocabulary(): Promise<Partial<Services>> {
  return { ...(await seedSignedIn()), vocabularyStore: seedVocabulary() };
}

// P12: an uploaded recording whose server copy is cleaned up (the ready golden, Light), opening on Clean. The phone's
// raw lines are the golden's clean lines with each fix put back to what was heard.
export const cleanup = cleanupReadyGolden as CleanupView;
export async function seedCleanRecording(): Promise<Partial<Services>> {
  const repo = createMemoryRepo({ newId: () => 'r1' });
  const { recording } = await repo.add({
    ...row(
      'Architecture sync: blob storage',
      'plaud',
      'Voice recorder',
      `${mockupsDay}T11:00:00+07:00`,
      2851000,
      'arch',
    ),
    audioUri: 'file:///harness/arch.m4a',
  });
  await repo.update(recording.id, { stage: 'uploaded', serverId: 'server-1', words: 6120 });
  const segments = cleanup.segments ?? [];
  await repo.appendSegments(
    recording.id,
    segments.map((s, i) => ({
      startMs: s.startMs,
      endMs: segments[i + 1]?.startMs ?? s.startMs + 8000,
      text: [...s.fixes]
        .sort((a, b) => b.start - a.start)
        .reduce((text, f) => text.slice(0, f.start) + f.heardAs + text.slice(f.end), s.text),
    })),
  );
  harness.params = { id: recording.id };
  harness.player = { playing: false, currentTime: 0 };
  const api = apiWithNoSummary('server-1');
  api.cleanups.set('server-1', cleanup);
  // Speakers not found yet, so the screen shows the plain transcript the Clean and Raw switch works on.
  const golden = needsAudioGolden as RecordingSpeakers;
  const speakers = createFakeSpeakersApi();
  speakers.get = async () => ({
    speakers: { ...golden.speakers, state: 'none', statusLabel: null },
    segments: [],
    audioUrl: null,
  });
  return { repo, api, speakers, vocabularyStore: seedVocabulary() };
}

// P13: Write as from a long press on "cube control", which 4 other recordings also say.
export async function seedWriteAs(): Promise<Partial<Services>> {
  const api = createFakeRecordingsApi();
  api.affectedIds = ['r2', 'r3', 'r4', 'r5'];
  return { ...(await seedSignedInWithVocabulary()), api };
}

// Types the word to write into the Write as sheet.
export async function typeWriteAs(): Promise<void> {
  const input = document.querySelector<HTMLInputElement>('input[aria-label="Write as"]');
  if (!input) return;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setValue.call(input, 'kubectl');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 400));
}

// Scrolls the open Settings group so the Clean-up section sits at the bottom of the phone, as in the P10 mock-up.
export async function scrollToCleanup(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 150));
  const page = document.querySelector<HTMLElement>('[data-testid="screen-settings-group"]');
  const group = document.querySelector<HTMLElement>('[data-testid="section-settings-cleanup"]');
  if (page && group)
    page.scrollTop +=
      group.getBoundingClientRect().bottom - page.getBoundingClientRect().bottom + 16;
  await new Promise((resolve) => setTimeout(resolve, 50));
}

// Scrolls the open Settings group so the While-the-phone-is-locked section sits at the bottom of the phone, under Upload.
export async function scrollToLockedSync(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 150));
  const page = document.querySelector<HTMLElement>('[data-testid="screen-settings-group"]');
  const group = document.querySelector<HTMLElement>('[data-testid="section-settings-locked-sync"]');
  if (page && group)
    page.scrollTop +=
      group.getBoundingClientRect().bottom - page.getBoundingClientRect().bottom + 16;
  await new Promise((resolve) => setTimeout(resolve, 50));
}

// Scrolls the open Settings group to the bottom, where the Webhooks section is.
export async function scrollToIntegrations(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 150));
  const page = document.querySelector<HTMLElement>('[data-testid="screen-settings-group"]');
  if (page) page.scrollTop = page.scrollHeight;
  await new Promise((resolve) => setTimeout(resolve, 50));
}

// Scrolls the open summary down to its Action items, where the owner chips are.
export async function scrollToActionItems(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 150));
  const heading = [...document.querySelectorAll<HTMLElement>('*')].find(
    (d) => d.childElementCount === 0 && d.textContent?.toUpperCase() === 'ACTION ITEMS',
  );
  heading?.scrollIntoView({ block: 'start' });
  await new Promise((resolve) => setTimeout(resolve, 50));
}

// Opens the recording's menu and waits for the counts under the switch.
export async function openMenu(): Promise<void> {
  const frame = () => new Promise((resolve) => setTimeout(resolve, 30));
  await frame();
  document.querySelector<HTMLElement>('[aria-label="More"]')?.click();
  await new Promise((resolve) => setTimeout(resolve, 150));
}

// SCR-3 P10, P11 and P12: an uploaded recording whose server copy holds the given summary card.
export function seedSummaryRecording(card: SummaryCard, title: string, source: [string, string]) {
  return async (): Promise<Partial<Services>> => {
    const repo = createMemoryRepo({ newId: () => 'r1' });
    const { recording } = await repo.add({
      ...row(
        title,
        source[0] as NewRecording['sourceKind'],
        source[1],
        '2026-12-03T10:00:00+07:00',
        1915000,
        's',
      ),
      audioUri: 'file:///harness/s.m4a',
    });
    await repo.update(recording.id, {
      stage: 'uploaded',
      serverId: 'srv-sum',
      audioUploaded: true,
    });
    await repo.appendSegments(
      recording.id,
      transcript.map(([start, text], i) => ({
        startMs: start * 1000,
        endMs: (transcript[i + 1]?.[0] ?? start + 8) * 1000,
        text,
      })),
    );
    const api = createFakeRecordingsApi();
    api.summaries.set('srv-sum', card);
    // The speakers behind the owner chips: the summary golden's ownerSpeakerId is one of the done golden's speakers.
    const speakers = createFakeSpeakersApi();
    const golden = doneGolden as RecordingSpeakers;
    speakers.get = async () => ({
      speakers: golden.speakers,
      segments: golden.segments,
      audioUrl: 'https://scribe.example.com/api/recordings/srv-sum/audio',
    });
    harness.params = { id: recording.id };
    harness.player = { playing: false, currentTime: 680 };
    return { repo, api, speakers };
  };
}

export const seedSummaryReady = seedSummaryRecording(
  readyOwnersGolden as SummaryCard,
  'Weekly planning',
  ['plaud', 'Plaud NOTE'],
);
export const seedSummaryRunning = seedSummaryRecording(
  runningGolden as SummaryCard,
  'Lecture 6: Consensus and Raft',
  ['file', 'Files'],
);

// SCR-806 P15: someone else's recording with a ready summary, read only.
export async function seedSharedSummary(): Promise<Partial<Services>> {
  const api = createFakeRecordingsApi();
  const real = api.getRecording;
  api.getRecording = async (id) => ({
    ...(await real(id)),
    summary: readyOwnersGolden as SummaryCard,
  });
  harness.params = { id: 'shared-1' };
  harness.player = { playing: false, currentTime: 0 };
  return { ...(await seedSignedIn()), api };
}

// SCR-8 P15: Settings behind a sign-in proxy. Settings reads the sign-in method and this phone's row with fetch.
export async function seedSettingsProxy(): Promise<Partial<Services>> {
  const answers: Record<string, unknown> = {
    '/auth/options': { mode: 'proxy', proxy: { name: 'Acme sign-in' } },
    '/auth/device-sessions': {
      devices: [{ current: true, deviceName: 'Pixel 8', signedInLabel: '5 Dec' }],
    },
  };
  window.fetch = async (input) => {
    const path = new URL(String(input)).pathname;
    const body = Object.entries(answers).find(([suffix]) => path.endsWith(suffix))?.[1];
    return new Response(JSON.stringify(body ?? {}), { status: body ? 200 : 404 });
  };
  const session = createFakeSessionStore({
    serverUrl: 'https://scribe.acme.example',
    secret: 'swd_harness',
    deviceId: 'd1',
    me: {
      signedIn: true,
      name: 'Sam',
      email: 'sam@acme.example',
      photoUrl: null,
      state: 'approved',
      isAdmin: false,
    },
  });
  // The account client reads the session it is given, so it is built over this one, not the base set's signed-out one.
  const authHeaders = createFakeAuthHeaderSource(session);
  return { session, authHeaders, account: createFakeAccountApi(session, authHeaders) };
}

// SCR-8 P13: the Shared chip on, as Settings › Shared with you opens it.
export async function seedSharedList(): Promise<Partial<Services>> {
  harness.params = { shared: '1' };
  return seedHome();
}

// P6: signed in, Parakeet selected, and Start while recording saved as on. The harness reports no memory, which never
// blocks the switch.
export async function seedWhileRecording(): Promise<Partial<Services>> {
  const models = createFakeModelStore();
  await models.select('parakeet-tdt-0.6b-int8');
  const headStartSettings = createFakeHeadStartSettings({ whileRecording: true });
  return { ...(await seedSignedIn()), models, headStartSettings };
}

// The model store with the given language list and speech model selected, for the languages scenarios.
export async function seedLanguages(
  list: LanguageList,
  modelId: string,
): Promise<Partial<Services>> {
  const models = createFakeModelStore();
  await models.setLanguages(list);
  await models.select(modelId);
  return { models };
}

// The model store for the speech-model screens: the given list and selected model, and only `ready` models on the
// phone (the fake store says every model is ready).
export async function seedSpeech(
  list: LanguageList,
  modelId: string,
  ready: string[],
): Promise<Partial<Services>> {
  const { models } = await seedLanguages(list, modelId);
  const base = models!;
  models!.state = (id) =>
    ready.includes(id) ? { status: 'ready', progress: 1 } : { status: 'missing', progress: 0 };
  return { ...(await seedSignedIn()), models: base };
}

// A recording heard in English and Thai (A1, A2): two spans, and lines that carry their language. In speech words
// (D18) the English lines hold 81 and the Thai lines about 19, so the Heard row reads 81% and 19%.
const englishLines = [
  'Then we move the prompt to the first press',
  'Show one line of why above the button here',
  'People who import files never see it at all',
];
const thaiLine = 'สวัสดีครับ'.repeat(8) + 'สวัสดี';
export const seedMixedRecording = () => mixedRecording(true);
// A1 is the phone's own transcript: with a server copy the page would show the server's speaker view instead.
export const seedMixedRecordingOnPhone = () => mixedRecording(false);
async function mixedRecording(onServer: boolean): Promise<Partial<Services>> {
  const base = await seedRecording();
  const repo = base.repo!;
  // A fixed transcribed time (A2 prints it) and a server copy, so the sheets can mention the summary.
  await repo.rename('r1', 'Supplier call, Bangkok');
  await repo.update('r1', {
    language: 'en',
    words: 100,
    durationMs: 3_520_000,
    ...(onServer ? { serverId: 'srv-mixed' } : {}),
    engine: 'sherpa-onnx:whisper-small',
    uploadedAt: `${mockupsDay}T10:59:00+07:00`,
    languages: [
      { fromMs: 0, codes: ['en', 'th'] },
      { fromMs: 767_000, codes: ['en'] },
    ],
  });
  await repo.clearSegments('r1');
  const lines = Array.from({ length: 9 }, (_, i) => ({
    text: englishLines[i % englishLines.length],
    language: 'en',
  }));
  lines.splice(7, 0, { text: thaiLine, language: 'th' });
  await repo.appendSegments(
    'r1',
    lines.map((line, i) => ({ startMs: i * 8000, endMs: (i + 1) * 8000, ...line })),
  );
  const ai = createFakeAiApi();
  ai.recordingAi = {
    ...ai.recordingAi!,
    tasks: [
      {
        ...ai.recordingAi!.tasks[0],
        tokensLabel: '4,210 tokens',
        costLabel: '$0.002',
      },
    ],
    totalLabel: null,
    footnote: null,
  };
  const { models } = await seedLanguages(
    [
      { code: 'en', on: true },
      { code: 'th', on: true },
      { code: 'ja', on: false },
    ],
    'whisper-small',
  );
  return { ...base, ai, models, api: apiWithNoSummary('srv-mixed') };
}

// Opens the recording's menu, then its Details sheet.
export async function openDetails(): Promise<void> {
  await openMenu();
  document.querySelector<HTMLElement>('[aria-label="Details"]')?.click();
  await new Promise((resolve) => setTimeout(resolve, 150));
}

export const recordingScreen = () =>
  createElement(RecordingScreen, { now: () => new Date(`${mockupsDay}T10:48:00+07:00`) });

const at = (time: string) => () => new Date(`${mockupsDay}T${time}+07:00`);
export const recordingsAt1048 = () => createElement(RecordingsScreen, { now: at('10:48:00') });
export const recordingAt1048 = () => createElement(RecordingScreen, { now: at('10:48:00') });
export const recordingAt1158 = () => createElement(RecordingScreen, { now: at('11:58:00') });
export const writeAsSheet = () =>
  createElement(WriteAsSheet, {
    line: { index: 2, startMs: 796000, text: 'cube control' },
    serverId: 'server-1',
    onClose: () => undefined,
  });

export {
  ButtonsScreen,
  GroupScreen,
  LockStartScreen,
  PlaudConnectScreen,
  PlaudDeviceScreen,
  RecordingScreen,
  RecordScreen,
  SettingsScreen,
  SharedRecordingScreen,
  SharedScreen,
  SignInScreen,
  SourcesScreen,
  VocabularyScreen,
};

// SCR-1605 P1: the summary tab with the owner's tags at the top.
export const seedSummaryTagged = seedSummaryRecording(
  {
    ...(readyOwnersGolden as SummaryCard),
    tags: [
      { id: 'tag-acme', name: 'Acme rollout', colour: '#5562d6' },
      { id: 'tag-budget', name: 'Budget', colour: '#7d8a1f' },
    ],
  },
  'Acme rollout: pilot moves to Monday',
  ['mic', 'Phone mic'],
);

// SCR-1605 P3: tagged by hand, with no summary because the recording is too short.
export const seedTagsNoSummary = seedSummaryRecording(
  {
    ...(noSummaryGolden as SummaryCard),
    state: 'tooShort',
    stateLabel: 'Too short to summarise',
    stateDetail: 'A recording needs at least 80 words.',
    tags: [{ id: 'tag-office', name: 'Office move', colour: '#a0622d' }],
  },
  'Reminder: call the electrician',
  ['mic', 'Phone mic'],
);

// SCR-1605 P3: a card with no summary opens on the Transcript tab, so the shot taps Summary first.
export async function openSummaryTab(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 30));
  const tab = document.querySelector<HTMLElement>('[data-testid="recording-tab-summary"]');
  if (!tab) throw new Error('The Summary tab is not on the page');
  tab.click();
  await new Promise((resolve) => setTimeout(resolve, 150));
}
