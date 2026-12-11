// One scenario per phone screen: the C6 core fakes seeded with what design/scr-2-v1/scr-2-v1-mockups.html shows.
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
import { SettingsScreen } from '../src/screens/settings/SettingsScreen';
import { SharedScreen } from '../src/screens/shared/SharedScreen';
import { SignInScreen } from '../src/screens/signIn/SignInScreen';
import { SourcesScreen } from '../src/screens/sources/SourcesScreen';
import { scenarios as voiceScenarios } from './scr14/voice';
import { scenarios as progressScenarios } from './scr861/progress';
import { scenarios as settingsScenarios } from './scr861/settings';
import { scenarios as speakersScenarios } from './scr861/speakers';
import { harness } from './harnessState';
import type { screenNames } from './screenNames';

export interface Scenario {
  Screen: () => React.JSX.Element | null;
  // Seeds the fakes; the returned overrides go to ServicesProvider.
  seed?: () => Promise<Partial<Services>>;
  // Runs once the screen is mounted (drives the recorder meter, for example).
  after?: () => Promise<void>;
}

const mockupsDay = '2026-12-05';
const row = (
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

async function seedHome(): Promise<Partial<Services>> {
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
function seedLockStart(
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
async function seedLockScreenTag(): Promise<Partial<Services>> {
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

const transcript: [number, string][] = [
  [684, 'The numbers from last week say about a third never finish the second screen.'],
  [692, "I think it's the permissions prompt. We ask for the microphone before we've said why."],
  [707, 'Could we move it to when they first press record?'],
  [712, 'Yes, and show one line of why above the button.'],
  [721, 'What about people who only import files? They never need the mic.'],
  [728, "Then they never see the prompt at all. That's the point."],
  [735, 'Fine. Second thing: the empty state on the web still says Notes.'],
  [742, "That's left over from the template. It should say Recordings."],
];

async function seedRecording(): Promise<Partial<Services>> {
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
function apiWithNoSummary(serverId: string) {
  const api = createFakeRecordingsApi();
  api.summaries.set(serverId, noSummaryGolden as SummaryCard);
  return api;
}

// A recording with a server copy, whose speakers the fake serves as the golden K2 view.
async function seedSpeakersRecording(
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
const seedSpeakersDone = () =>
  seedSpeakersRecording(
    doneGolden as RecordingSpeakers,
    { audio: true, uploaded: true, title: 'Weekly planning', sourceName: 'Voice recorder' },
    892,
  );

// P13: the audio stayed on the phone, so the server has no speakers.
const seedNeedsAudio = () =>
  seedSpeakersRecording(
    needsAudioGolden as RecordingSpeakers,
    { audio: true, uploaded: false, title: '1:1 with Sam', sourceName: 'Phone mic' },
    0,
  );

async function seedSignedIn(): Promise<Partial<Services>> {
  const session = createFakeSessionStore({
    serverUrl: 'https://scribe.example.com',
    secret: 'swd_harness',
    deviceId: 'd1',
    me: {
      signedIn: true,
      name: 'Joel Dickson',
      email: 'joel@example.com',
      photoUrl: null,
      state: 'approved',
      isAdmin: false,
    },
  });
  return { session, authHeaders: createFakeAuthHeaderSource(session) };
}

// The record screen follows the recorder's status (C3): the scenario plays a recording on the fake mic. The meter
// takes a bar for each status the screen sees, so the screen shows the same bars every run.
let recordMic: FakeMicSource;

function seedRecord(cardsEnabled: boolean) {
  return async (): Promise<Partial<Services>> => {
    recordMic = createFakeMicSource();
    return { mic: recordMic, cardPermission: createFakeCardPermission(cardsEnabled) };
  };
}

async function driveMeter(endMs: number): Promise<void> {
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

const plaudNote: DiscoveredDevice = {
  sourceKind: 'plaud',
  id: 'p1',
  name: 'Voice recorder',
  protocolVersion: 20,
  serial: '8810B30280253374',
  firmware: '1.7',
};

// P5 lists the paired recorder under Connected, as the mock-up does.
async function seedPairedDevice(): Promise<Partial<Services>> {
  const deviceSources = createFakeDeviceSources();
  deviceSources.add(plaudNote);
  return { deviceSources };
}

async function seedConnect(): Promise<Partial<Services>> {
  return { deviceDiscovery: createFakeDeviceDiscovery([plaudNote]) };
}

// P1 shows the mock-up's sample server typed in, so the button is at full strength.
async function typeServer(): Promise<void> {
  const input = document.querySelector<HTMLInputElement>('[data-testid="sign-in-server-input"]');
  if (!input) return;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setValue.call(input, 'scribe.example.com');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 30));
}

// P7 shows the device already picked: the steps below "Find it" only exist once a device is chosen.
async function pickFoundDevice(): Promise<void> {
  const frame = () => new Promise((resolve) => setTimeout(resolve, 30));
  await frame();
  document.querySelector<HTMLElement>('[data-testid="found-p1"]')?.click();
  await frame();
}

// Opens P2's search and types a query.
async function searchForCall(): Promise<void> {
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

const item = (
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

async function seedDevice(): Promise<Partial<Services>> {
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
async function seedSettingsWithWebhooks(): Promise<Partial<Services>> {
  const webhooks = createFakeWebhooksApi();
  webhooks.summaryValue = { ...webhooks.summaryValue, mineOn: 2, mineFailing: 1, serverCount: 2 };
  return { ...(await seedSignedIn()), webhooks };
}

// P11: an uploaded recording with "Send to webhooks" off, so the menu's hint names the counts.
async function seedKeepOut(): Promise<Partial<Services>> {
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
const seedVocabulary = () =>
  createFakeVocabularyStore({
    ...(phoneVocabularyGolden as PhoneVocabularyView),
    syncedAt: new Date(Date.now() - 2 * 60000 - 5000).toISOString(),
  });

// P10 and P11: signed in, with the vocabulary synced.
async function seedSignedInWithVocabulary(): Promise<Partial<Services>> {
  return { ...(await seedSignedIn()), vocabularyStore: seedVocabulary() };
}

// P12: an uploaded recording whose server copy is cleaned up (the ready golden, Light), opening on Clean. The phone's
// raw lines are the golden's clean lines with each fix put back to what was heard.
const cleanup = cleanupReadyGolden as CleanupView;
async function seedCleanRecording(): Promise<Partial<Services>> {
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
async function seedWriteAs(): Promise<Partial<Services>> {
  const api = createFakeRecordingsApi();
  api.affectedIds = ['r2', 'r3', 'r4', 'r5'];
  return { ...(await seedSignedInWithVocabulary()), api };
}

// Types the word to write into the Write as sheet.
async function typeWriteAs(): Promise<void> {
  const input = document.querySelector<HTMLInputElement>('input[aria-label="Write as"]');
  if (!input) return;
  const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
  setValue.call(input, 'kubectl');
  input.dispatchEvent(new Event('input', { bubbles: true }));
  await new Promise((resolve) => setTimeout(resolve, 400));
}

// Scrolls Settings so the Clean-up group sits at the bottom of the phone, as in the P10 mock-up.
async function scrollToCleanup(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 150));
  const page = document.querySelector<HTMLElement>('[data-testid="screen-p6-settings"]');
  const group = document.querySelector<HTMLElement>('[data-testid="section-settings-cleanup"]');
  if (page && group)
    page.scrollTop +=
      group.getBoundingClientRect().bottom - page.getBoundingClientRect().bottom + 16;
  await new Promise((resolve) => setTimeout(resolve, 50));
}

// Scrolls Settings so the While-the-phone-is-locked group sits at the bottom of the phone, under Upload.
async function scrollToLockedSync(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 150));
  const page = document.querySelector<HTMLElement>('[data-testid="screen-p6-settings"]');
  const group = document.querySelector<HTMLElement>('[data-testid="section-settings-locked-sync"]');
  if (page && group)
    page.scrollTop +=
      group.getBoundingClientRect().bottom - page.getBoundingClientRect().bottom + 16;
  await new Promise((resolve) => setTimeout(resolve, 50));
}

// Scrolls Settings to the bottom, where the Integrations section is.
async function scrollToIntegrations(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 150));
  const page = document.querySelector<HTMLElement>('[data-testid="screen-p6-settings"]');
  if (page) page.scrollTop = page.scrollHeight;
  await new Promise((resolve) => setTimeout(resolve, 50));
}

// Scrolls the open summary down to its Action items, where the owner chips are.
async function scrollToActionItems(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, 150));
  const heading = [...document.querySelectorAll<HTMLElement>('*')].find(
    (d) => d.childElementCount === 0 && d.textContent?.toUpperCase() === 'ACTION ITEMS',
  );
  heading?.scrollIntoView({ block: 'start' });
  await new Promise((resolve) => setTimeout(resolve, 50));
}

// Opens the recording's menu and waits for the counts under the switch.
async function openMenu(): Promise<void> {
  const frame = () => new Promise((resolve) => setTimeout(resolve, 30));
  await frame();
  document.querySelector<HTMLElement>('[aria-label="More"]')?.click();
  await new Promise((resolve) => setTimeout(resolve, 150));
}

// SCR-3 P10, P11 and P12: an uploaded recording whose server copy holds the given summary card.
function seedSummaryRecording(card: SummaryCard, title: string, source: [string, string]) {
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

const seedSummaryReady = seedSummaryRecording(readyOwnersGolden as SummaryCard, 'Weekly planning', [
  'plaud',
  'Plaud NOTE',
]);
const seedSummaryRunning = seedSummaryRecording(
  runningGolden as SummaryCard,
  'Lecture 6: Consensus and Raft',
  ['file', 'Files'],
);

// SCR-806 P15: someone else's recording with a ready summary, read only.
async function seedSharedSummary(): Promise<Partial<Services>> {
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
async function seedSettingsProxy(): Promise<Partial<Services>> {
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
  return { session, authHeaders: createFakeAuthHeaderSource(session) };
}

// SCR-8 P13: the Shared chip on, as Settings › Shared with you opens it.
async function seedSharedList(): Promise<Partial<Services>> {
  harness.params = { shared: '1' };
  return seedHome();
}

const recordingScreen = () =>
  createElement(RecordingScreen, { now: () => new Date(`${mockupsDay}T10:48:00+07:00`) });

export const scenarios: Record<(typeof screenNames)[number], Scenario> = {
  'p1-sign-in': { Screen: SignInScreen, after: typeServer },
  'p2-recordings': {
    // The mock-ups' clock: 10:48 on their day.
    Screen: () =>
      createElement(RecordingsScreen, { now: () => new Date(`${mockupsDay}T10:48:00+07:00`) }),
    seed: seedHome,
  },
  // The search field open with a query, together with the All chip.
  'p2-recordings-search': {
    Screen: () =>
      createElement(RecordingsScreen, { now: () => new Date(`${mockupsDay}T10:48:00+07:00`) }),
    seed: seedHome,
    after: searchForCall,
  },
  'p3-record': { Screen: RecordScreen, seed: seedRecord(true), after: () => driveMeter(767000) },
  // P10 of design/scr-560-lock-screen: the same recording with notifications off, so the banner shows.
  'p10-record-notifications-off': {
    Screen: RecordScreen,
    seed: seedRecord(false),
    after: () => driveMeter(41000),
  },
  // P11 and P13 of design/scr-558-lock-screen-start: the lock-screen start setup page on Android and on iPhone.
  'p11-lock-start-android': { Screen: LockStartScreen, seed: seedLockStart('android') },
  'p13-lock-start-iphone': { Screen: LockStartScreen, seed: seedLockStart('ios') },
  // P14: the Lock screen tag on a list row, wrapping to its own line at the parity width.
  // SCR-559 P15 to P18 of design/scr-559-hardware-buttons: the button rows, and the guide on each platform.
  'p15-lock-start-android-buttons': {
    Screen: LockStartScreen,
    seed: seedLockStart('android', { tileAdded: true, recordEntry: false, maker: 'samsung' }),
  },
  'p16-buttons-galaxy': {
    Screen: ButtonsScreen,
    seed: seedLockStart('android', { tileAdded: true, recordEntry: true, maker: 'samsung' }),
  },
  'p17-lock-start-iphone-buttons': {
    Screen: LockStartScreen,
    seed: seedLockStart('ios', { actionButton: true }),
  },
  'p18-buttons-iphone': {
    Screen: ButtonsScreen,
    seed: seedLockStart('ios', { actionButton: true }),
  },
  'p14-recordings-lock-screen-tag': {
    Screen: () =>
      createElement(RecordingsScreen, { now: () => new Date(`${mockupsDay}T10:48:00+07:00`) }),
    seed: seedLockScreenTag,
  },
  'p4-recording': {
    Screen: () =>
      createElement(RecordingScreen, { now: () => new Date(`${mockupsDay}T10:48:00+07:00`) }),
    seed: seedRecording,
  },
  'p10-recording-speakers': {
    Screen: () =>
      createElement(RecordingScreen, { now: () => new Date(`${mockupsDay}T10:48:00+07:00`) }),
    seed: seedSpeakersDone,
  },
  // The naming sheet on the unnamed Speaker 4 is opened by screens.spec.ts.
  'p11-name-speaker': {
    Screen: () =>
      createElement(RecordingScreen, { now: () => new Date(`${mockupsDay}T10:48:00+07:00`) }),
    seed: seedSpeakersDone,
  },
  'p13-needs-audio': {
    Screen: () =>
      createElement(RecordingScreen, { now: () => new Date(`${mockupsDay}T10:48:00+07:00`) }),
    seed: seedNeedsAudio,
  },
  'p5-sources': { Screen: SourcesScreen, seed: seedPairedDevice },
  'p6-settings': { Screen: SettingsScreen, seed: seedSignedIn },
  'p6-settings-locked-sync': {
    Screen: SettingsScreen,
    seed: seedSignedIn,
    after: scrollToLockedSync,
  },
  'p7-connect-plaud': { Screen: PlaudConnectScreen, seed: seedConnect, after: pickFoundDevice },
  'p8-plaud-device': { Screen: PlaudDeviceScreen, seed: seedDevice },
  'p9-shared': {
    Screen: SharedScreen,
    seed: async () => {
      harness.shared = {
        files: [
          {
            path: 'file:///shared/PTT-20261202-WA0007.opus',
            fileName: 'PTT-20261202-WA0007.opus',
            mimeType: 'audio/ogg',
          },
        ],
      };
      return {};
    },
  },
  'p10-settings-with-webhooks': {
    Screen: SettingsScreen,
    seed: seedSettingsWithWebhooks,
    after: scrollToIntegrations,
  },
  'p11-keep-one-recording-out': {
    Screen: () =>
      createElement(RecordingScreen, { now: () => new Date(`${mockupsDay}T10:48:00+07:00`) }),
    seed: seedKeepOut,
    after: openMenu,
  },
  'p10-settings-cleanup': {
    Screen: SettingsScreen,
    seed: seedSignedInWithVocabulary,
    after: scrollToCleanup,
  },
  'p11-vocabulary': { Screen: VocabularyScreen, seed: seedSignedInWithVocabulary },
  'p12-recording-clean-raw': {
    Screen: () =>
      createElement(RecordingScreen, { now: () => new Date(`${mockupsDay}T11:58:00+07:00`) }),
    seed: seedCleanRecording,
  },
  'p13-write-as': {
    Screen: () =>
      createElement(WriteAsSheet, {
        line: { index: 2, startMs: 796000, text: 'cube control' },
        serverId: 'server-1',
        onClose: () => undefined,
      }),
    seed: seedWriteAs,
    after: typeWriteAs,
  },
  // SCR-3 P10, P11, P12: the summary tab ready (owner chips), still being made, and the menu over it.
  'p10-recording-summary': { Screen: recordingScreen, seed: seedSummaryReady },
  'p10-recording-summary-owners': {
    Screen: recordingScreen,
    seed: seedSummaryReady,
    after: scrollToActionItems,
  },
  'p11-summary-progress': { Screen: recordingScreen, seed: seedSummaryRunning },
  'p12-recording-menu': { Screen: recordingScreen, seed: seedSummaryReady, after: openMenu },
  // SCR-8 P15 and P13, and SCR-806 P15 (a shared recording's summary, read only).
  'p15-settings-proxy': { Screen: SettingsScreen, seed: seedSettingsProxy },
  'p13-shared-recording': {
    Screen: () =>
      createElement(RecordingsScreen, { now: () => new Date(`${mockupsDay}T10:48:00+07:00`) }),
    seed: seedSharedList,
  },
  'p15-shared-summary-read-only': { Screen: SharedRecordingScreen, seed: seedSharedSummary },
  ...progressScenarios,
  ...speakersScenarios,
  ...settingsScenarios,
  ...voiceScenarios,
};
