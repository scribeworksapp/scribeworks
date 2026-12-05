// One scenario per phone screen: the C6 core fakes seeded with what design/scr-2-v1/scr-2-v1-mockups.html shows.
import type { Services } from '../src/services/Services';
import type { NearbyDevice } from '../src/core/devices/NearbyDevicesStore';
import { createFakeNearbyDevicesStore } from '../src/core/devices/fakeNearbyDevicesStore';
import { createMemoryRepo } from '../src/core/recordings/memoryRepo';
import type { NewRecording } from '../src/core/recordings/RecordingsRepo';
import type { PipelineStage } from '../src/core/recordings/types';
import { createFakeSessionStore } from '../src/core/session/fakeSessionStore';
import { RecordingScreen } from '../src/screens/recording/RecordingScreen';
import { RecordScreen } from '../src/screens/record/RecordScreen';
import { RecordingsScreen } from '../src/screens/home/RecordingsScreen';
import { SettingsScreen } from '../src/screens/settings/SettingsScreen';
import { SharedScreen } from '../src/screens/shared/SharedScreen';
import { SignInScreen } from '../src/screens/signIn/SignInScreen';
import { SourcesScreen } from '../src/screens/sources/SourcesScreen';
import { harness, touch } from './harnessState';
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
      'Plaud',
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
    row('Plaud · 5 Dec 07:15', 'plaud', 'Plaud', `${mockupsDay}T07:15:00+07:00`, 1084000, 'c'),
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
      'Plaud',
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
    name: 'Plaud NOTE',
    batteryPct: 64,
    newCount: 3,
    state: 'copying',
    progress: 0.33,
  };
  return { repo, nearbyDevices: createFakeNearbyDevicesStore([device]) };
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
      'Plaud NOTE',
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
  return { session };
}

async function driveMeter(): Promise<void> {
  const frame = () => new Promise((resolve) => setTimeout(resolve, 30));
  const press = document.querySelector<HTMLElement>('[aria-label="Record"]');
  press?.click();
  await frame();
  harness.recorder.isRecording = true;
  for (let i = 0; i < 40; i++) {
    harness.recorder.durationMillis = 767000 - (40 - i) * 100;
    harness.recorder.metering = -60 + 45 * Math.abs(Math.sin(i / 3)) * (0.6 + 0.4 * Math.cos(i));
    touch();
    await frame();
  }
  harness.recorder.durationMillis = 767000;
  touch();
  await frame();
}

export const scenarios: Record<(typeof screenNames)[number], Scenario> = {
  'p1-sign-in': { Screen: SignInScreen },
  'p2-recordings': { Screen: RecordingsScreen, seed: seedHome },
  'p3-record': { Screen: RecordScreen, after: driveMeter },
  'p4-recording': { Screen: RecordingScreen, seed: seedRecording },
  'p5-sources': { Screen: SourcesScreen },
  'p6-settings': { Screen: SettingsScreen, seed: seedSignedIn },
  // P7 (connect a Plaud) and P8 (the device) are placeholders until the Plaud screens land: adding each is one line, e.g.
  // 'p7-connect-plaud': { Screen: PlaudConnectScreen },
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
};
