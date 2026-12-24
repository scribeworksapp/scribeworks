import { describe, expect, it } from 'vitest';
import type { ScheduleReason } from '../../modules/lock-card';
import { createFakeLockedSync } from '../core/lockedSync/fakeLockedSync';
import { createFakeLockedSyncSettings } from '../core/lockedSync/fakeLockedSyncSettings';
import type { Stage } from '../core/pipeline/Pipeline';
import { runPipeline } from '../core/pipeline/runPipeline';
import { createFakeMicSource } from '../core/recorder/fakeMicSource';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import type { PipelineStage } from '../core/recordings/types';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { createMemoryWindowStore } from '../core/speakers/memoryWindowStore';
import { createFakePowerPolicy } from '../core/transcribe/fakeTranscribe';
import { createFakeThermal } from '../core/transcribe/fakeThermal';
import { createMobileDataOnce } from '../core/upload/MobileDataOnce';
import { ApiFailure, type RecordingsApi } from '../core/upload/RecordingsApi';
import { createFakeRecordingsApi, createFakeUploadSettings } from '../core/upload/fakeUpload';
import { createCoreFakeServices } from '../services/coreFakeServices';
import type { Services } from '../services/Services';
import { createUploadStage } from '../upload/uploadStage';
import { startLockedSync, type HostEnv } from './host';
import { createLockCardPresenter } from './presenter';

const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

// The host with the real presenter, pipeline and upload stage, and a stand-in for WorkManager whose constraints always
// hold: a scheduled window opens as soon as its delay has passed on the fake clock.
function setup(options: { appState?: string; wifi?: boolean; api?: RecordingsApi } = {}) {
  const repo = createMemoryRepo();
  const lockedSync = createFakeLockedSync();
  lockedSync.setWindowKind('worker');
  const power = createFakePowerPolicy();
  const thermal = createFakeThermal();
  const settings = createFakeLockedSyncSettings();
  const uploadSettings = createFakeUploadSettings();
  const mobileDataOnce = createMobileDataOnce();
  let transcribing = false;
  // Waits on a low battery like the real stage; otherwise holds the row in `transcribing` until the window closes, as a long recording does.
  const transcribe: Stage = {
    name: 'transcribe',
    accepts: (r) => r.stage === 'queued',
    async run(r, { signal }) {
      if (power.level < 0.2 && !power.charging) {
        await repo.update(r.id, { stage: 'paused_battery' });
        return;
      }
      await repo.update(r.id, { stage: 'transcribing' });
      transcribing = true;
      await new Promise((_, reject) =>
        signal.addEventListener('abort', () => reject(new Error('Stopped')), { once: true }),
      );
    },
  };
  const upload = createUploadStage({
    api: options.api ?? createFakeRecordingsApi(),
    settings: uploadSettings,
    phoneName: 'Phone',
    mobileDataOnce,
    networkAllowed: async (useMobileData) => useMobileData || options.wifi !== false,
    sleep: async () => undefined,
    random: () => 1,
    removeFile: async () => undefined,
    windows: createMemoryWindowStore(),
    now: () => '2026-12-14T03:40:00.000Z',
  });
  let active = true;
  const gated = [transcribe, upload].map((stage) => ({
    ...stage,
    accepts: (r: Parameters<Stage['accepts']>[0]) => active && stage.accepts(r),
  }));
  const runner = runPipeline(gated, {
    repo,
    signal: new AbortController().signal,
    now: () => '2026-12-14T03:40:00.000Z',
  });
  const pipeline = {
    ...runner,
    setActive: (next: boolean) => void (active = next),
    stop: async () => {
      active = false;
      await runner.stop();
    },
  };
  const services: Services = createCoreFakeServices();
  Object.assign(services, {
    lockedSync,
    pipeline,
    repo,
    mic: createFakeMicSource(),
    power,
    thermal,
    lockedSyncSettings: settings,
    lockCardPresenter: createLockCardPresenter(),
    mobileDataOnce,
    uploadSettings,
    session: createFakeSessionStore({
      serverUrl: 'https://scribe.example.com',
      secret: 's',
      deviceId: 'd',
      me: {
        signedIn: true,
        name: 'Sam',
        email: 'sam@example.com',
        photoUrl: null,
        state: 'approved',
        isAdmin: false,
      },
    }),
  });
  let now = 0;
  const env: HostEnv = {
    platform: 'android',
    appState: () => options.appState ?? 'background',
    onAppState: () => () => undefined,
    onNetwork: () => () => undefined,
    now: () => now,
  };
  startLockedSync(services, env);

  let next: { reason: ScheduleReason; at: number } | null = null;
  const schedule = lockedSync.schedule;
  lockedSync.schedule = (reason, delayMs) => {
    schedule(reason, delayMs);
    next = { reason, at: now + delayMs };
  };
  const opened: { reason: ScheduleReason; at: number }[] = [];
  const openWindow = async () => {
    await lockedSync.begin({ title: '', text: '', progress: null, ongoing: false, action: null });
    await settle();
  };
  return {
    repo,
    lockedSync,
    power,
    settings,
    uploadSettings,
    opened,
    openWindow,
    transcribing: () => transcribing,
    // Opens the first window, then every scheduled one whose time comes within `ms`. Stops at `max` windows.
    async run(ms: number, max = 200) {
      await openWindow();
      while (next && next.at <= ms && opened.length < max && !lockedSync.windowOpen) {
        const due: { reason: ScheduleReason; at: number } = next;
        next = null;
        now = Math.max(now, due.at);
        opened.push(due);
        await openWindow();
      }
    },
    add: async (id: string, stage: PipelineStage, error?: { stage: string; message: string }) => {
      const { recording } = await repo.add({
        sourceKind: 'mic',
        sourceName: 'Phone mic',
        externalId: id,
        title: 'Mic',
        recordedAt: '2026-12-14T10:31:00+07:00',
        durationMs: 1000,
        audioUri: 'file:///a.m4a',
        mimeType: 'audio/mp4',
      });
      await repo.update(recording.id, {
        stage,
        progress: stage === 'queued' ? 0 : 1,
        error,
        language: 'en',
        engine: 'whisper-small',
      });
      return recording.id;
    },
  };
}

const refusing = (): RecordingsApi & { tries: number } => {
  const api = {
    ...createFakeRecordingsApi(),
    tries: 0,
    createRecording: async (): Promise<never> => {
      api.tries++;
      throw new ApiFailure('client', 400, 'Bad Request');
    },
  };
  return api;
};

const refused = { stage: 'upload', message: 'Bad Request' };
const idleMinutes = [1, 3, 7, 15, 31, 63, 123, 183];

// SCR-885: WorkManager's constraint already holds, so a window asked for with no delay opens at once.
describe('a window that did no work never leads straight to another one', () => {
  const openedMinutes = (t: ReturnType<typeof setup>) => t.opened.map((w) => w.at / MINUTE);

  it('Idle_RefusedUploadIsTriedAgainLessAndLess', async () => {
    const api = refusing();
    const t = setup({ api });
    await t.add('refused', 'failed', refused);
    await t.run(4 * HOUR);
    expect(openedMinutes(t)).toEqual(idleMinutes);
    expect(new Set(t.opened.map((w) => w.reason))).toEqual(new Set(['network']));
    expect(api.tries).toBe(idleMinutes.length + 1);
  });

  it('Idle_RefusedUploadWithTheAppInFront', async () => {
    const t = setup({ api: refusing(), appState: 'active' });
    await t.add('refused', 'failed', refused);
    await t.run(4 * HOUR);
    expect(openedMinutes(t)).toEqual(idleMinutes);
  });

  it('Idle_WifiTheAppDoesNotSeeAsWifi', async () => {
    const t = setup({ wifi: false });
    await t.add('waiting', 'waiting_network');
    await t.run(4 * HOUR);
    expect(openedMinutes(t)).toEqual(idleMinutes);
    expect(t.opened[0]!.reason).toBe('wifi');
  });

  it('Idle_ChargerTheAppDoesNotSee', async () => {
    const low = setup();
    low.power.set({ level: 0.15, charging: false });
    await low.add('long', 'queued');
    await low.run(4 * HOUR);
    expect(openedMinutes(low)).toEqual(idleMinutes);

    const only = setup();
    await only.settings.set({ onlyWhileCharging: true });
    only.power.set({ charging: false });
    await only.add('long', 'queued');
    await only.run(4 * HOUR);
    expect(openedMinutes(only)).toEqual(idleMinutes);
  });

  it('Idle_AWindowThatMadeProgressCarriesOnAtOnce', async () => {
    const api: RecordingsApi = {
      ...createFakeRecordingsApi(),
      putAudio: async () => {
        throw new ApiFailure('client', 413, 'Too large');
      },
    };
    const t = setup({ api });
    await t.uploadSettings.set({ uploadAudio: true });
    await t.add('half', 'transcribed');
    await t.run(10 * MINUTE);
    // The first window created the recording on the server. The next ones only had the audio refused again.
    expect(openedMinutes(t)).toEqual([0, 1, 3, 7]);
  });

  it('Idle_TryAgainStartsTheWaitsOver', async () => {
    const t = setup({ api: refusing() });
    await t.add('refused', 'failed', refused);
    await t.run(7 * MINUTE);
    t.lockedSync.emit('action', { id: 'try_again' });
    await settle();
    await t.openWindow();
    expect(t.lockedSync.calls.filter((c) => c.method === 'schedule').at(-1)).toEqual({
      method: 'schedule',
      reason: 'network',
      delayMs: MINUTE,
    });
  });

  it('Idle_AnUnfinishedRecordingBesideARefusedOneHoldsTheWindowOpen', async () => {
    const t = setup({ api: refusing() });
    await t.add('refused', 'failed', refused);
    await t.add('long', 'queued');
    await t.run(4 * HOUR);
    expect(t.transcribing()).toBe(true);
    expect(t.lockedSync.windowOpen).toBe(true);
    expect(t.opened).toEqual([]);
  });

  it('Idle_PluggingInIsSeenWhenTheWindowOpens', async () => {
    const t = setup();
    t.power.set({ level: 0.15, charging: false });
    t.power.refresh = async () => t.power.set({ level: 0.16, charging: true });
    await t.add('long', 'queued');
    await t.openWindow();
    expect(t.transcribing()).toBe(true);
    expect(t.lockedSync.windowOpen).toBe(true);
  });
});
