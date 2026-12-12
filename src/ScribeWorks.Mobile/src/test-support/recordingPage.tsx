import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { createFakeLiveConnection } from '@scribeworks/core/testing';
import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import { createFakePipeline } from '../core/pipeline/fakePipeline';
import { createFakeRecordingsRepo } from '../core/recordings/fakeRecordingsRepo';
import type { NewRecording, RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { CleanupView } from '../core/cleanup/types';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import type { SessionStore } from '../core/session/SessionStore';
import { createMemoryWindowStore } from '../core/speakers/memoryWindowStore';
import { createFakeSpeakersApi } from '../core/speakers/fakeSpeakersApi';
import type { RecordingSpeakers, SpeakersApi } from '../core/speakers/SpeakersApi';
import type { SummaryCard } from '../core/summary/types';
import { ApiFailure } from '../core/upload/RecordingsApi';
import { createFakeRecordingsApi, createFakeUploadSettings } from '../core/upload/fakeUpload';
import { createFakeWebhooksApi } from '../core/webhooks/fakeWebhooksApi';
import { RecordingScreen } from '../screens/recording/RecordingScreen';
import { ToastProvider } from '../theme/Toast';
import { ServicesProvider } from '../services/ServicesProvider';
import { signedInTestStore } from '../testing/signedInTestSession';
import { withSessionAuth } from '../testing/withSessionAuth';

// What the recording-page specs share: one recording, the fakes behind it, and the whole RecordingScreen rendered
// with its providers. Each region's spec file renders the screen through these and asserts on its own region.
// A spec file declares its own jest.mock for expo-router (jest hoists it per file).

// A fixed clock, so the labels can't race midnight.
export const fixedNow = new Date(2026, 11, 5, 12, 0);

export const recordingBase: NewRecording = {
  sourceKind: 'plaud',
  sourceName: 'Recorder',
  externalId: 'x',
  title: 'Recorder · 5 Dec 07:15',
  recordedAt: '2026-12-05T07:15:00+07:00',
  durationMs: 60_000,
  audioUri: 'file:///a.m4a',
  mimeType: 'audio/mp4',
};

export async function setupRecording(
  over: Partial<NewRecording> = {},
  uploadSettings = createFakeUploadSettings(),
  prepare?: (repo: RecordingsRepo) => Promise<void>,
  authHeaders?: AuthHeaderSource,
) {
  const repo: RecordingsRepo = createFakeRecordingsRepo();
  const webhooks = createFakeWebhooksApi();
  const pipeline = createFakePipeline();
  const speakerWindows = createMemoryWindowStore();
  await speakerWindows.append('rec-1', {
    index: 0,
    startMs: 0,
    endMs: 1000,
    turns: [],
    speakers: [],
  });
  await repo.add({ ...recordingBase, ...over });
  await repo.appendSegments('rec-1', [
    { startMs: 0, endMs: 4000, text: 'Hello there' },
    { startMs: 4000, endMs: 9000, text: 'Second line' },
  ]);
  await prepare?.(repo);
  const session = createFakeSessionStore();
  const services = {
    ...withSessionAuth(session, {
      repo,
      pipeline,
      webhooks,
      uploadSettings,
      speakers: createFakeSpeakersApi(),
      speakerWindows,
    }),
    ...(authHeaders ? { authHeaders } : {}),
  };
  await render(
    <ToastProvider>
      <ServicesProvider overrides={services}>
        <RecordingScreen now={() => fixedNow} />
      </ServicesProvider>
    </ToastProvider>,
  );
  await screen.findByText('Hello there');
  return { repo, pipeline, webhooks, speakerWindows };
}

// iOS runs a row's action once the sheet's Modal has finished closing (its onDismiss, which Jest's Modal never calls).
// Jest draws no Modal once it is closed, so take onDismiss while the sheet is open.
export async function openMenu(item: string) {
  await fireEvent.press(screen.getByLabelText('More'));
  const row = await screen.findByText(item);
  const onDismiss = screen.container.queryAll((i) => i.type === 'Modal')[0]?.props.onDismiss;
  await fireEvent.press(row);
  await act(async () => onDismiss?.());
}

export const cleanupGolden = (name: string): CleanupView =>
  JSON.parse(
    readFileSync(join(__dirname, '../../../contracts/cleanup', `${name}.json`), 'utf8'),
  ) as CleanupView;

// A recording that is on the server (serverId srv-1) when `cleaned` is not undefined; the fake server knows `view`.
export async function setupCleanup(
  view: CleanupView | Error | null,
  opts: { uploaded?: boolean; live?: ReturnType<typeof createFakeLiveConnection> } = {},
) {
  const { uploaded = true, live } = opts;
  const repo: RecordingsRepo = createFakeRecordingsRepo();
  const api = createFakeRecordingsApi();
  await repo.add(recordingBase);
  if (uploaded) await repo.update('rec-1', { serverId: 'srv-1' });
  await repo.appendSegments('rec-1', [
    { startMs: 0, endMs: 4000, text: 'Hello there' },
    { startMs: 4000, endMs: 9000, text: 'Second line' },
  ]);
  if (view instanceof Error) jest.spyOn(api, 'getCleanup').mockRejectedValue(view);
  else if (view) api.cleanups.set('srv-1', view);
  const speakers = createFakeSpeakersApi();
  speakers.failWith('get', new ApiFailure('offline'));
  const session = live ? signedInTestStore() : createFakeSessionStore();
  await render(
    <ToastProvider>
      <ServicesProvider
        overrides={withSessionAuth(session, {
          repo,
          api,
          pipeline: createFakePipeline(),
          speakers,
          ...(live ? { live: () => live } : {}),
        })}
      >
        <RecordingScreen />
      </ServicesProvider>
    </ToastProvider>,
  );
  return { api };
}

function viewIn(
  state: RecordingSpeakers['speakers']['state'],
  from: RecordingSpeakers,
): RecordingSpeakers {
  return { ...from, speakers: { ...from.speakers, state } };
}

export async function setupWithSpeakers({
  state = 'done',
  serverId = 'server-1' as string | null,
  audioUri = recordingBase.audioUri,
  failGet = false,
  getFailure,
  session = createFakeSessionStore(),
  live,
  cleanup,
}: {
  state?: RecordingSpeakers['speakers']['state'];
  serverId?: string | null;
  audioUri?: string | null;
  failGet?: boolean;
  getFailure?: ApiFailure;
  session?: SessionStore;
  live?: ReturnType<typeof createFakeLiveConnection>;
  // The clean-up view the server answers with for the recording.
  cleanup?: CleanupView;
} = {}) {
  const repo: RecordingsRepo = createFakeRecordingsRepo();
  const pipeline = createFakePipeline();
  const api = createFakeRecordingsApi();
  if (cleanup && serverId) api.cleanups.set(serverId, cleanup);
  const fake = createFakeSpeakersApi();
  const done = await fake.get('server-1');
  const speakers: SpeakersApi = {
    ...fake,
    get: async () => {
      if (failGet) throw new ApiFailure('offline');
      if (getFailure) throw getFailure;
      return viewIn(state, done);
    },
  };
  await repo.add({ ...recordingBase, audioUri });
  await repo.appendSegments('rec-1', [{ startMs: 0, endMs: 4000, text: 'Hello there' }]);
  if (serverId) await repo.update('rec-1', { serverId });
  await render(
    <ToastProvider>
      <ServicesProvider
        overrides={withSessionAuth(session, {
          repo,
          ...(cleanup ? { api } : {}),
          pipeline,
          speakers,
          ...(live ? { live: () => live } : {}),
        })}
      >
        <RecordingScreen />
      </ServicesProvider>
    </ToastProvider>,
  );
  await screen.findByText(recordingBase.title);
  return { repo, pipeline, fake };
}

// The goldens are the shape: read at run time, as the other specs do.
export const summaryGolden = (name: string): SummaryCard =>
  JSON.parse(
    readFileSync(join(__dirname, '../../../contracts/summaries', `${name}.json`), 'utf8'),
  ) as SummaryCard;

const summaryBase: NewRecording = {
  sourceKind: 'plaud',
  sourceName: 'Recorder',
  externalId: 'x',
  title: 'Weekly planning',
  recordedAt: '2026-12-03T10:00:00+07:00',
  durationMs: 1_915_000,
  audioUri: 'file:///a.m4a',
  mimeType: 'audio/mp4',
};

export async function setupSummary(
  card: SummaryCard | Error | null,
  serverId: string | null = 'srv-1',
) {
  const repo: RecordingsRepo = createFakeRecordingsRepo();
  const api = createFakeRecordingsApi();
  const getSummary = jest.spyOn(api, 'getSummary');
  await repo.add(summaryBase);
  if (serverId) await repo.update('rec-1', { serverId });
  await repo.appendSegments('rec-1', [
    { startMs: 0, endMs: 700_000, text: 'Opening line' },
    { startMs: 700_000, endMs: 800_000, text: 'Hash of the audio' },
    { startMs: 800_000, endMs: 900_000, text: 'Last line' },
  ]);
  // Speakers stay offline, so the transcript tab is the plain list these tests read (SCR-5 owns the speakers view).
  const speakers = createFakeSpeakersApi();
  speakers.failWith('get', new ApiFailure('offline'));
  if (card instanceof Error) getSummary.mockRejectedValue(card);
  else if (card) api.summaries.set('srv-1', card);
  await render(
    <ToastProvider>
      <ServicesProvider
        overrides={withSessionAuth(createFakeSessionStore(), {
          repo,
          api,
          pipeline: createFakePipeline(),
          speakers,
        })}
      >
        <RecordingScreen />
      </ServicesProvider>
    </ToastProvider>,
  );
  return { api, getSummary };
}
