import { describe, expect, it } from 'vitest';
import type { CardPayload } from '../../modules/lock-card';
import { createFakeLockedSync } from '../core/lockedSync/fakeLockedSync';
import { createFakeLockedSyncSettings } from '../core/lockedSync/fakeLockedSyncSettings';
import type { LockCardPresenter, PresenterResult } from '../core/lockedSync/LockCardPresenter';
import { createFakePipeline } from '../core/pipeline/fakePipeline';
import { createFakeMicSource } from '../core/recorder/fakeMicSource';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import type { NewRecording } from '../core/recordings/RecordingsRepo';
import type { PipelineStage } from '../core/recordings/types';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { createFakeThermal } from '../core/transcribe/fakeThermal';
import { createFakePowerPolicy } from '../core/transcribe/fakeTranscribe';
import { createMobileDataOnce } from '../core/upload/MobileDataOnce';
import { createFakeUploadSettings } from '../core/upload/fakeUpload';
import { createCoreFakeServices } from '../services/coreFakeServices';
import type { Services } from '../services/Services';
import { runLockedSyncTask } from './headless';
import { startLockedSync, type HostEnv, type LockedSyncPipeline } from './host';

const flush = async () => {
  for (let i = 0; i < 5; i++) await new Promise((r) => setImmediate(r));
};

const card = (text: string): CardPayload => ({
  title: 'ScribeWorks',
  text,
  progress: null,
  ongoing: true,
  action: null,
});

// The hosted pipeline as a spec double: kick starts a drain that only finishes when the spec says so.
function controllablePipeline(order: string[]) {
  let release: (() => void) | null = null;
  let held: Promise<void> | null = null;
  let hold = false;
  let stopGate: Promise<void> | null = null;
  let openStop: (() => void) | null = null;
  const base = createFakePipeline();
  const p = {
    ...base,
    active: true,
    resumes: 0,
    holdDrains(on: boolean) {
      hold = on;
    },
    // The next stop() stays pending until releaseStop().
    holdStop() {
      stopGate = new Promise<void>((r) => (openStop = r));
    },
    releaseStop() {
      openStop?.();
    },
    finishDrain() {
      release?.();
    },
    kick() {
      base.kick();
      order.push('kick');
      if (hold && !held) {
        hold = false;
        held = new Promise<void>((r) => {
          release = () => {
            held = null;
            release = null;
            order.push('drain-finished');
            r();
          };
        });
      }
    },
    resumeFails: false,
    async resume() {
      p.resumes++;
      if (p.resumeFails) throw new Error('resume failed');
      order.push('resume');
    },
    setActive(active: boolean) {
      p.active = active;
      order.push(`active:${active}`);
    },
    // Like HostedPipeline.stop(): gate off first, then abort, then resolve when idle.
    async stop() {
      order.push('stop');
      p.active = false;
      release?.();
      const gate = stopGate;
      stopGate = null;
      await gate;
    },
    async idle() {
      order.push('idle');
      await held;
    },
  };
  return p satisfies LockedSyncPipeline & object;
}

const row = (externalId: string): NewRecording => ({
  sourceKind: 'mic',
  sourceName: 'Phone mic',
  externalId,
  title: 'Mic',
  recordedAt: '2026-12-06T07:15:00+07:00',
  durationMs: 1000,
  audioUri: 'file:///a.m4a',
  mimeType: 'audio/mp4',
});

// Working while anything is in motion, waiting on the network, otherwise done. Words are irrelevant here.
const presenter: LockCardPresenter = {
  present(rows) {
    const live = rows.filter((r) => r.stage !== 'uploaded');
    const working = live.some((r) =>
      ['queued', 'transcribing', 'transcribed', 'uploading', 'paused_hot'].includes(r.stage),
    );
    const waiting = live.length > 0;
    return {
      phase: working ? 'working' : waiting ? 'waiting' : 'done',
      card: card(working ? 'Working' : waiting ? 'Waiting' : 'Synced'),
      schedule: !working && waiting ? { reason: 'wifi', delayMs: 1000 } : null,
      widget: { toSync: live.length, lastSyncAt: null },
    };
  },
};

function setup(options: { platform?: 'android' | 'ios'; appState?: string } = {}) {
  const order: string[] = [];
  const services: Services = createCoreFakeServices();
  const lockedSync = createFakeLockedSync();
  const pipeline = controllablePipeline(order);
  const repo = createMemoryRepo();
  const mic = createFakeMicSource();
  const power = createFakePowerPolicy();
  const settings = createFakeLockedSyncSettings();
  const thermal = createFakeThermal();
  const wrap = <K extends 'end' | 'schedule' | 'update' | 'begin'>(name: K) => {
    const original = lockedSync[name] as (...args: never[]) => unknown;
    (lockedSync as unknown as Record<string, unknown>)[name] = (...args: never[]) => {
      order.push(name);
      return original(...args);
    };
  };
  (['end', 'schedule', 'update', 'begin'] as const).forEach(wrap);
  Object.assign(services, {
    lockedSync,
    pipeline,
    repo,
    mic,
    power,
    lockedSyncSettings: settings,
    lockCardPresenter: presenter,
    session: createFakeSessionStore(),
    thermal,
    mobileDataOnce: createMobileDataOnce(),
    uploadSettings: createFakeUploadSettings(),
  });
  let appState = options.appState ?? 'background';
  const appListeners = new Set<(s: string) => void>();
  let clock = 0;
  const env: HostEnv = {
    platform: options.platform ?? 'android',
    appState: () => appState,
    onAppState: (l) => {
      appListeners.add(l);
      return () => void appListeners.delete(l);
    },
    onNetwork: () => () => undefined,
    now: () => clock,
  };
  return {
    services,
    lockedSync,
    pipeline,
    repo,
    mic,
    power,
    thermal,
    settings,
    order,
    env,
    handle: () => startLockedSync(services, env),
    setAppState(next: string) {
      appState = next;
      appListeners.forEach((l) => l(next));
    },
    advance(ms: number) {
      clock += ms;
    },
    add: async (id: string, stage: PipelineStage = 'queued') => {
      const { recording } = await repo.add(row(id));
      if (stage !== 'queued') await repo.update(recording.id, { stage });
      return recording;
    },
    calls: (method: string) => lockedSync.calls.filter((c) => c.method === method),
  };
}

describe('locked-sync host', () => {
  it('Host_BackgroundWithWorkBegins', async () => {
    const t = setup({ appState: 'active' });
    await t.add('a');
    t.handle();
    await flush();
    t.setAppState('background');
    await flush();
    expect(t.calls('begin')).toHaveLength(1);
    expect(t.pipeline.active).toBe(true);
    // The app's own stage may still be finishing, so the host's own window never resets rows.
    expect(t.pipeline.resumes).toBe(0);
  });

  it('Host_BeginRefusedRunsNothing', async () => {
    const t = setup({ appState: 'active' });
    await t.add('a');
    t.lockedSync.setBeginResult(false);
    t.handle();
    await flush();
    t.setAppState('background');
    await flush();
    expect(t.calls('begin')).toHaveLength(1);
    expect(t.calls('update')).toHaveLength(0);
    expect(t.order).not.toContain('kick');
    expect(t.pipeline.active).toBe(false);
  });

  it('Host_NotAllowedWhenSettingOff', async () => {
    const t = setup({ appState: 'active' });
    await t.add('a');
    await t.settings.set({ transcribeWhileLocked: false });
    t.handle();
    await flush();
    t.setAppState('background');
    await flush();
    expect(t.calls('begin')).toHaveLength(0);
  });

  it('Host_OnlyWhileChargingRespected', async () => {
    const t = setup({ appState: 'active' });
    await t.add('a');
    await t.settings.set({ onlyWhileCharging: true });
    t.power.set({ charging: false });
    t.handle();
    await flush();
    t.setAppState('background');
    await flush();
    expect(t.calls('begin')).toHaveLength(0);
  });

  it('Host_ExternalOpenNotAllowedEnds', async () => {
    const t = setup();
    await t.add('a');
    await t.settings.set({ transcribeWhileLocked: false });
    t.handle();
    t.lockedSync.setWindowKind('worker');
    await t.lockedSync.begin(card('x'));
    await flush();
    expect(t.calls('end')).toEqual([{ method: 'end', card: null, lingerMs: 0 }]);
    expect(t.order).not.toContain('kick');
  });

  it('Host_ExternalOpenRunsPipeline', async () => {
    const t = setup();
    await t.add('a');
    t.handle();
    t.lockedSync.setWindowKind('worker');
    await t.lockedSync.begin(card('x'));
    await flush();
    expect(t.pipeline.active).toBe(true);
    expect(t.order).toContain('kick');
  });

  it('Host_IosArmsWhileWorkingInFront', async () => {
    const t = setup({ platform: 'ios', appState: 'active' });
    t.handle();
    await flush();
    await t.add('a', 'transcribed');
    await flush();
    expect(t.calls('arm').at(-1)).toMatchObject({ card: { text: 'Working' } });
    await t.repo.update((await t.repo.list())[0]!.id, { stage: 'uploaded' });
    await flush();
    expect(t.calls('arm').at(-1)).toMatchObject({ card: null });
  });

  it('Host_IosStopInAppBegins', async () => {
    const t = setup({ platform: 'ios', appState: 'active' });
    t.handle();
    await flush();
    await t.add('a');
    await flush();
    expect(t.calls('begin')).toHaveLength(1);
  });

  it('Host_IosOldNoWindow', async () => {
    const t = setup({ platform: 'ios', appState: 'active' });
    t.lockedSync.setContinuedSupported(false);
    t.handle();
    await flush();
    await t.add('a');
    await flush();
    expect(t.calls('begin')).toHaveLength(0);
    expect(t.calls('arm').at(-1)).toMatchObject({ card: null });
  });

  it('Host_DoneLingers60sOnlyAfterWork', async () => {
    const worked = setup();
    const a = await worked.add('a');
    worked.handle();
    await worked.lockedSync.begin(card('x'));
    await flush();
    await worked.repo.update(a.id, { stage: 'uploaded' });
    await flush();
    expect(worked.calls('end').at(-1)).toMatchObject({
      card: { text: 'Synced' },
      lingerMs: 60_000,
    });

    const idle = setup();
    const b = await idle.add('b', 'uploaded');
    void b;
    idle.handle();
    await idle.lockedSync.begin(card('x'));
    await flush();
    expect(idle.calls('end').at(-1)).toEqual({ method: 'end', card: null, lingerMs: 0 });
  });

  it('Host_WaitingStopsAndSchedules', async () => {
    const t = setup();
    await t.add('a', 'waiting_network');
    t.handle();
    await t.lockedSync.begin(card('x'));
    await flush();
    const stop = t.order.indexOf('stop');
    const end = t.order.indexOf('end');
    const schedule = t.order.indexOf('schedule');
    expect(stop).toBeGreaterThan(-1);
    expect(stop).toBeLessThan(end);
    expect(end).toBeLessThan(schedule);
    expect(t.calls('schedule')).toEqual([{ method: 'schedule', reason: 'wifi', delayMs: 60_000 }]);
  });

  it('Host_ClosedBudgetPostsPausedNoButton', async () => {
    const t = setup();
    const contexts: boolean[] = [];
    t.services.lockCardPresenter = {
      present(rows, ctx) {
        contexts.push(ctx.budgetUsed);
        const result = presenter.present(rows, ctx) as PresenterResult;
        return ctx.budgetUsed
          ? { ...result, phase: 'waiting', card: { ...card('Paused · carries on later') } }
          : result;
      },
    };
    await t.add('a', 'transcribing');
    t.handle();
    t.pipeline.holdDrains(true);
    t.lockedSync.setWindowKind('service');
    await t.lockedSync.begin(card('x'));
    await flush();
    t.lockedSync.emit('window', { state: 'closed', kind: 'service', reason: 'budget' });
    await flush();
    expect(contexts.at(-1)).toBe(true);
    const end = t.calls('end').at(-1);
    expect(end).toMatchObject({
      card: { text: 'Paused · carries on later', action: null },
      lingerMs: 0,
    });
  });

  it('Host_ClosedExpiredStopsPipeline', async () => {
    const t = setup();
    await t.add('a', 'transcribing');
    t.handle();
    t.pipeline.holdDrains(true);
    await t.lockedSync.begin(card('x'));
    await flush();
    t.order.length = 0;
    t.lockedSync.emit('window', { state: 'closed', kind: 'service', reason: 'expired' });
    await flush();
    expect(t.order[0]).toBe('active:false');
    expect(t.order).toContain('stop');
    expect(t.order.indexOf('stop')).toBeLessThan(t.order.indexOf('end'));
  });

  it.each(['limit', 'expired'] as const)(
    'Host_Android_%sCloseWithWorkLeftSchedulesLater',
    async (reason) => {
      const t = setup();
      await t.add('a', 'transcribing');
      t.handle();
      t.pipeline.holdDrains(true);
      await t.lockedSync.begin(card('x'));
      await flush();
      t.order.length = 0;
      t.lockedSync.emit('window', { state: 'closed', kind: 'worker', reason });
      await flush();
      expect(t.calls('schedule')).toEqual([
        { method: 'schedule', reason: 'later', delayMs: 60_000 },
      ]);
      expect(t.order.indexOf('stop')).toBeLessThan(t.order.indexOf('schedule'));
    },
  );

  it('Host_Android_LimitCloseKeepsThePresentersOwnSchedule', async () => {
    const t = setup();
    await t.add('a', 'waiting_network');
    t.handle();
    await t.lockedSync.begin(card('x'));
    await flush();
    t.lockedSync.emit('window', { state: 'closed', kind: 'worker', reason: 'limit' });
    await flush();
    expect(t.calls('schedule')).toEqual([{ method: 'schedule', reason: 'wifi', delayMs: 60_000 }]);
  });

  it.each(['done', 'budget', 'stopped'] as const)(
    'Host_Android_%sCloseWithWorkLeftSchedulesNothingExtra',
    async (reason) => {
      const t = setup();
      await t.add('a', 'transcribing');
      t.handle();
      t.pipeline.holdDrains(true);
      await t.lockedSync.begin(card('x'));
      await flush();
      t.lockedSync.emit('window', { state: 'closed', kind: 'service', reason });
      await flush();
      expect(t.calls('schedule')).toEqual([]);
    },
  );

  it('Host_IosLimitCloseSchedulesNothing', async () => {
    const t = setup({ platform: 'ios' });
    await t.add('a', 'transcribing');
    t.handle();
    t.pipeline.holdDrains(true);
    await t.lockedSync.begin(card('x'));
    await flush();
    t.lockedSync.emit('window', { state: 'closed', kind: 'continued', reason: 'limit' });
    await flush();
    expect(t.calls('schedule')).toEqual([]);
  });

  it('Host_ThermalIsSubscribedOnce', async () => {
    // In production the native `thermal` event reaches the host through thermal.subscribe (nativeThermal), so a
    // second listener on the event, or a second subscribe, would run every thermal change twice.
    const t = setup();
    let subscriptions = 0;
    const subscribe = t.thermal.subscribe.bind(t.thermal);
    t.thermal.subscribe = (listener) => {
      subscriptions++;
      return subscribe(listener);
    };
    let eventListeners = 0;
    const addListener = t.lockedSync.addListener.bind(t.lockedSync);
    (t.lockedSync as { addListener: unknown }).addListener = (event: 'thermal', l: never) => {
      if (event === 'thermal') eventListeners++;
      return addListener(event, l);
    };
    await t.add('a');
    t.handle();
    await flush();
    expect(subscriptions + eventListeners).toBe(1);
  });

  it('Host_OneThermalChangeKicksOnce', async () => {
    const t = setup();
    await t.add('a');
    t.handle();
    await flush();
    t.lockedSync.emit('window', { state: 'open', kind: 'service' });
    await flush();
    const kicks = t.order.filter((o) => o === 'kick').length;
    t.thermal.set(true);
    await flush();
    expect(t.order.filter((o) => o === 'kick').length).toBe(kicks + 1);
  });

  it('Host_UseMobileDataAllowsWaitingIds', async () => {
    const t = setup();
    const waiting = await t.add('a', 'waiting_network');
    await t.add('b', 'transcribed');
    t.handle();
    await flush();
    const kicks = t.order.filter((o) => o === 'kick').length;
    t.lockedSync.emit('action', { id: 'use_mobile_data' });
    await flush();
    expect([...t.services.mobileDataOnce.ids()]).toEqual([waiting.id]);
    expect(t.order.filter((o) => o === 'kick').length).toBeGreaterThan(kicks);
  });

  it('Host_TryAgainRetriesFailedUploads', async () => {
    const t = setup();
    const failed = await t.add('a');
    await t.repo.update(failed.id, { stage: 'failed', error: { stage: 'upload', message: 'x' } });
    const other = await t.add('b');
    await t.repo.update(other.id, {
      stage: 'failed',
      error: { stage: 'transcribe', message: 'x' },
    });
    t.handle();
    await flush();
    t.lockedSync.emit('action', { id: 'try_again' });
    await flush();
    expect((await t.repo.get(failed.id))?.stage).toBe('transcribed');
    expect((await t.repo.get(other.id))?.stage).toBe('failed');
  });

  it('Host_ForegroundEndsWindow', async () => {
    const t = setup();
    await t.add('a', 'transcribing');
    t.handle();
    t.pipeline.holdDrains(true);
    await t.lockedSync.begin(card('x'));
    await flush();
    t.order.length = 0;
    t.setAppState('active');
    await flush();
    expect(t.calls('end').at(-1)).toEqual({ method: 'end', card: null, lingerMs: 0 });
    expect(t.order.indexOf('stop')).toBeGreaterThan(-1);
    expect(t.order.indexOf('stop')).toBeLessThan(t.order.indexOf('resume'));
    expect(t.pipeline.active).toBe(true);
  });

  it('Host_Android_ComingToFrontClearsTheCardAClosedWindowLeft', async () => {
    const t = setup();
    await t.add('a', 'transcribing');
    t.handle();
    t.pipeline.holdDrains(true);
    await t.lockedSync.begin(card('x'));
    await flush();
    t.lockedSync.emit('window', { state: 'closed', kind: 'service', reason: 'expired' });
    await flush();
    expect(t.calls('end').at(-1)).toMatchObject({ card: { text: 'Working' } });
    t.setAppState('active');
    await flush();
    expect(t.calls('end').at(-1)).toEqual({ method: 'end', card: null, lingerMs: 0 });
  });

  it('Host_Android_StartingInFrontClearsACardFromAnEarlierProcess', async () => {
    const t = setup({ appState: 'active' });
    t.handle();
    await flush();
    expect(t.calls('end')).toEqual([{ method: 'end', card: null, lingerMs: 0 }]);
  });

  it('Host_Android_StartingInTheBackgroundLeavesTheCard', async () => {
    const t = setup();
    t.handle();
    await flush();
    expect(t.calls('end')).toEqual([]);
  });

  it('Host_Ios_ComingToFrontWithoutAWindowEndsNothing', async () => {
    const t = setup({ platform: 'ios' });
    t.handle();
    t.setAppState('active');
    await flush();
    expect(t.calls('end')).toEqual([]);
  });

  it('Host_WidgetWrittenOnStageChange', async () => {
    const t = setup({ appState: 'active' });
    t.handle();
    await flush();
    const before = t.calls('writeWidget').length;
    const a = await t.add('a');
    await flush();
    await t.repo.update(a.id, { stage: 'transcribing' });
    await flush();
    expect(t.calls('writeWidget').length).toBeGreaterThanOrEqual(before + 2);
    expect(t.calls('writeWidget').at(-1)).toMatchObject({ snapshot: { toSync: 1 } });
  });

  it('Host_HeadlessResolvesAfterCloseCleanup', async () => {
    const t = setup();
    await t.add('a', 'transcribing');
    t.pipeline.holdDrains(true);
    let resolved = false;
    const task = runLockedSyncTask(t.services, t.env).then(() => (resolved = true));
    await flush();
    await t.lockedSync.begin(card('x'));
    await flush();
    expect(resolved).toBe(false);
    t.lockedSync.emit('window', { state: 'closed', kind: 'service', reason: 'expired' });
    await flush();
    await task;
    expect(t.order).toContain('stop');
    expect(t.calls('end').length).toBeGreaterThan(0);
    expect(resolved).toBe(true);
  });

  it('Host_HeadlessDoesNotResolveBeforeStopFinishes', async () => {
    const t = setup();
    await t.add('a', 'transcribing');
    let finishStop!: () => void;
    t.pipeline.stop = () => new Promise<void>((r) => (finishStop = r));
    let resolved = false;
    const task = runLockedSyncTask(t.services, t.env).then(() => (resolved = true));
    await flush();
    await t.lockedSync.begin(card('x'));
    await flush();
    t.lockedSync.emit('window', { state: 'closed', kind: 'service', reason: 'expired' });
    await flush();
    expect(resolved).toBe(false);
    expect(t.calls('end')).toHaveLength(0);
    finishStop();
    await task;
    expect(t.calls('end').length).toBeGreaterThan(0);
  });

  it('Host_WorkerOpenRetriesFailedUploads', async () => {
    const t = setup();
    const failed = await t.add('a');
    await t.repo.update(failed.id, { stage: 'failed', error: { stage: 'upload', message: 'x' } });
    t.handle();
    t.lockedSync.setWindowKind('worker');
    await t.lockedSync.begin(card('x'));
    await flush();
    expect((await t.repo.get(failed.id))?.stage).toBe('transcribed');
    expect(t.pipeline.resumes).toBe(1);
    expect(t.order.indexOf('resume')).toBeLessThan(t.order.indexOf('kick'));
  });

  it('Host_WorkerOpenWaitsForDrainBeforeClosing', async () => {
    const t = setup();
    const a = await t.add('a', 'transcribing');
    t.pipeline.holdDrains(true);
    t.handle();
    t.lockedSync.setWindowKind('worker');
    await t.lockedSync.begin(card('x'));
    await flush();
    // The row finishes, but the drain it started is still running: nothing may close yet.
    await t.repo.update(a.id, { stage: 'uploaded' });
    await flush();
    expect(t.calls('end')).toHaveLength(0);
    t.pipeline.finishDrain();
    await flush();
    expect(t.calls('end').at(-1)).toMatchObject({ lingerMs: 60_000 });
  });

  it('Host_PendingStopDrainedBeforeDone', async () => {
    const t = setup();
    // A stop made from the lock card sits in native until drain turns it into a row.
    t.mic.drain = async () => {
      t.order.push('drain');
      if ((await t.repo.list()).length === 0) await t.add('from-lock-card');
    };
    t.handle();
    t.lockedSync.setWindowKind('worker');
    await t.lockedSync.begin(card('x'));
    await flush();
    expect(t.order).toContain('drain');
    // The row was added and kicked before the host judged; it is working, not done.
    expect(t.calls('end')).toHaveLength(0);
    expect(t.order.indexOf('drain')).toBeLessThan(t.order.indexOf('kick'));
    const [recording] = await t.repo.list();
    expect(recording?.externalId).toBe('from-lock-card');
  });

  it('Host_OpenWhileInFrontDoesNotResume', async () => {
    const t = setup({ platform: 'ios', appState: 'active' });
    await t.add('a', 'transcribing');
    t.handle();
    await t.lockedSync.begin(card('x'));
    await flush();
    expect(t.pipeline.resumes).toBe(0);
    t.lockedSync.emit('window', { state: 'closed', kind: 'continued', reason: 'stopped' });
    await flush();
  });

  it('Host_StartIsIdempotent', async () => {
    const t = setup({ appState: 'active' });
    await t.add('a');
    const first = t.handle();
    const second = t.handle();
    await flush();
    expect(second).toBe(first);
    t.setAppState('background');
    await flush();
    expect(t.calls('begin')).toHaveLength(1);
  });

  it('Host_StopDuringDrainIsDrainedBeforeJudging', async () => {
    const t = setup();
    const a = await t.add('a', 'transcribing');
    let pendingStop = false;
    t.mic.drain = async () => {
      if (!pendingStop) return;
      pendingStop = false;
      t.order.push('drain-took-stop');
      await t.add('from-lock-card');
    };
    t.pipeline.holdDrains(true);
    t.handle();
    await t.lockedSync.begin(card('x'));
    await flush();
    pendingStop = true;
    await t.repo.update(a.id, { stage: 'uploaded' });
    t.pipeline.finishDrain();
    await flush();
    expect(t.order).toContain('drain-took-stop');
    expect(t.calls('end')).toHaveLength(0);
  });

  it('Host_TaskStartedAfterOpenStillResolvesAfterClose', async () => {
    const t = setup();
    await t.add('a', 'transcribing');
    t.pipeline.holdDrains(true);
    t.handle();
    await t.lockedSync.begin(card('x'));
    await flush();
    let resolved = false;
    const task = runLockedSyncTask(t.services, t.env).then(() => (resolved = true));
    await flush();
    expect(resolved).toBe(false);
    t.lockedSync.emit('window', { state: 'closed', kind: 'service', reason: 'expired' });
    await task;
    expect(resolved).toBe(true);
  });

  it('Host_DuplicateOpenIsIgnored', async () => {
    const t = setup();
    const failed = await t.add('a');
    await t.repo.update(failed.id, { stage: 'failed', error: { stage: 'upload', message: 'x' } });
    t.pipeline.holdDrains(true);
    t.handle();
    await t.lockedSync.begin(card('x'));
    await flush();
    t.lockedSync.emit('window', { state: 'open', kind: 'service' });
    await flush();
    expect(t.pipeline.resumes).toBe(1);
  });

  const failUpload = async (t: ReturnType<typeof setup>, id: string) => {
    const r = await t.add(id);
    await t.repo.update(r.id, { stage: 'failed', error: { stage: 'upload', message: 'x' } });
    return r;
  };
  const waitingRow = async (t: ReturnType<typeof setup>, id: string) => {
    const r = await t.add(id);
    await t.repo.update(r.id, { stage: 'waiting_network' });
    return r;
  };

  it('Host_GateOnAfterWaitingWhileInFrontIos', async () => {
    const t = setup({ platform: 'ios', appState: 'active' });
    await waitingRow(t, 'a');
    t.handle();
    await flush();
    await t.lockedSync.begin(card('x'));
    await flush();
    expect(t.pipeline.active).toBe(true);
  });

  it('Host_GateOnAfterWorkerWindowWhileInFront', async () => {
    const t = setup({ appState: 'active' });
    await waitingRow(t, 'a');
    t.handle();
    await flush();
    t.lockedSync.calls.length = 0; // the start in front clears any leftover card
    t.lockedSync.emit('window', { state: 'open', kind: 'worker' });
    await flush();
    expect(t.calls('end')).toHaveLength(1);
    expect(t.pipeline.active).toBe(true);
  });

  it('Host_GateOnAfterStoppedWhileInFront', async () => {
    const t = setup({ appState: 'active' });
    await t.add('a', 'transcribing');
    t.pipeline.holdDrains(true);
    t.handle();
    await t.lockedSync.begin(card('x'));
    await flush();
    t.lockedSync.emit('window', { state: 'closed', kind: 'continued', reason: 'stopped' });
    await flush();
    expect(t.pipeline.active).toBe(true);
  });

  it('Host_OpenDuringCloseCleanupIsNotEndedByOldCleanup', async () => {
    const t = setup();
    await t.add('a', 'transcribing');
    t.pipeline.holdDrains(true);
    t.handle();
    await t.lockedSync.begin(card('x'));
    await flush();
    t.pipeline.holdStop();
    t.lockedSync.emit('window', { state: 'closed', kind: 'service', reason: 'expired' });
    await flush();
    const endsBefore = t.calls('end').length;
    t.pipeline.holdDrains(true);
    t.lockedSync.emit('window', { state: 'open', kind: 'worker' });
    await flush();
    let resolved = false;
    const task = runLockedSyncTask(t.services, t.env).then(() => (resolved = true));
    t.pipeline.releaseStop();
    await flush();
    // The old cleanup ends its own window once, and nothing touches the new one.
    expect(t.calls('end').length).toBe(endsBefore + 1);
    expect(resolved).toBe(false);
    expect(t.pipeline.active).toBe(true);
    t.lockedSync.emit('window', { state: 'closed', kind: 'worker', reason: 'expired' });
    await task;
    expect(resolved).toBe(true);
  });

  it('Host_OpenEventAfterBeginResolvesIsStillOwn', async () => {
    const t = setup({ appState: 'active' });
    await t.add('a');
    const failed = await failUpload(t, 'b');
    t.handle();
    await flush();
    // Native sends the open event after begin() has already resolved.
    t.lockedSync.begin = async () => true;
    t.setAppState('background');
    await flush();
    t.lockedSync.emit('window', { state: 'open', kind: 'service' });
    await flush();
    expect(t.pipeline.resumes).toBe(0);
    expect((await t.repo.get(failed.id))?.stage).toBe('failed');
  });

  it('Host_DisposeRemovesListeners', async () => {
    const t = setup();
    await t.add('a', 'transcribing');
    t.pipeline.holdDrains(true);
    t.handle().dispose();
    t.lockedSync.emit('window', { state: 'open', kind: 'service' });
    await flush();
    expect(t.calls('update')).toHaveLength(0);
    expect(t.pipeline.active).toBe(true);
  });

  it('Host_CardUpdateNotThrottledAtStageChange', async () => {
    const t = setup();
    const r = await t.add('a', 'transcribing');
    t.pipeline.holdDrains(true);
    t.handle();
    await t.lockedSync.begin(card('x'));
    await flush();
    const before = t.calls('update').length;
    await t.repo.update(r.id, { stage: 'uploading' });
    await flush();
    expect(t.calls('update').length).toBeGreaterThan(before);
  });

  it('Host_ForegroundWithoutWindowDoesNotResume', async () => {
    const t = setup({ appState: 'active' });
    await waitingRow(t, 'a');
    t.handle();
    await flush();
    t.setAppState('background');
    await flush();
    t.setAppState('active');
    await flush();
    expect(t.calls('begin')).toHaveLength(0);
    expect(t.pipeline.resumes).toBe(0);
  });

  it('Host_IosDisarmsWhenSettingTurnedOff', async () => {
    const t = setup({ platform: 'ios', appState: 'active' });
    await t.add('a');
    t.handle();
    await flush();
    expect(t.calls('arm').at(-1)).toMatchObject({ card: { text: 'Working' } });
    await t.settings.set({ transcribeWhileLocked: false });
    await flush();
    expect(t.calls('arm').at(-1)).toMatchObject({ card: null });
  });

  it('Host_ClosedInFrontResumesAndKicks', async () => {
    const t = setup({ appState: 'active' });
    await t.add('a', 'transcribing');
    t.pipeline.holdDrains(true);
    t.handle();
    await flush();
    t.lockedSync.emit('window', { state: 'open', kind: 'worker' });
    await flush();
    t.order.length = 0;
    t.lockedSync.emit('window', { state: 'closed', kind: 'worker', reason: 'limit' });
    await flush();
    // The stopped stage is reset and drained again, with the gate back on first.
    const stop = t.order.indexOf('stop');
    const resume = t.order.indexOf('resume');
    expect(t.pipeline.resumes).toBe(1);
    expect(resume).toBeGreaterThan(stop);
    expect(t.order.slice(resume).includes('kick')).toBe(true);
    expect(t.order.lastIndexOf('active:true')).toBeLessThan(resume);
    expect(t.pipeline.active).toBe(true);
  });

  it('Host_HeadlessResolvesWhenResumeRejectsInFront', async () => {
    const t = setup({ appState: 'active' });
    await t.add('a', 'transcribing');
    t.pipeline.holdDrains(true);
    t.pipeline.resumeFails = true;
    t.handle();
    await flush();
    t.lockedSync.emit('window', { state: 'open', kind: 'worker' });
    await flush();
    let resolved = false;
    const task = runLockedSyncTask(t.services, t.env).then(() => (resolved = true));
    t.lockedSync.emit('window', { state: 'closed', kind: 'worker', reason: 'limit' });
    await task;
    expect(resolved).toBe(true);
  });

  describe('waits for charging', () => {
    const waitingCard = {
      title: 'Waits for charging',
      text: 'Carries on when you plug in.',
      ongoing: false,
      action: null,
    };

    it('Host_Android_UnpluggedOnlyWhileChargingSchedulesChargingAndPostsCard', async () => {
      const t = setup({ appState: 'active' });
      await t.add('a');
      await t.settings.set({ onlyWhileCharging: true });
      t.power.set({ charging: false });
      t.handle();
      await flush();
      t.lockedSync.calls.length = 0; // the start in front clears any leftover card
      t.setAppState('background');
      await flush();
      expect(t.calls('begin')).toHaveLength(0);
      expect(t.calls('end')).toEqual([
        { method: 'end', card: expect.objectContaining(waitingCard), lingerMs: 0 },
      ]);
      expect(t.calls('schedule')).toEqual([{ method: 'schedule', reason: 'charging', delayMs: 0 }]);
    });

    it('Host_Android_WorkerOpenUnpluggedOnlyWhileChargingWaitsForCharging', async () => {
      const t = setup();
      await t.add('a');
      await t.settings.set({ onlyWhileCharging: true });
      t.power.set({ charging: false });
      t.handle();
      t.lockedSync.setWindowKind('worker');
      await t.lockedSync.begin(card('x'));
      await flush();
      expect(t.order).not.toContain('kick');
      expect(t.calls('end').at(-1)).toMatchObject({ card: waitingCard, lingerMs: 0 });
      expect(t.calls('schedule')).toEqual([
        { method: 'schedule', reason: 'charging', delayMs: 60_000 },
      ]);
    });

    it('Host_Android_NoWorkLeftSchedulesNoChargingWorker', async () => {
      const t = setup({ appState: 'active' });
      await t.settings.set({ onlyWhileCharging: true });
      t.power.set({ charging: false });
      t.handle();
      await flush();
      t.lockedSync.calls.length = 0; // the start in front clears any leftover card
      t.setAppState('background');
      await flush();
      expect(t.calls('schedule')).toEqual([]);
      expect(t.calls('end')).toEqual([]);
    });

    it('Host_Android_ChargingWorkerWindowRunsThePipeline', async () => {
      const t = setup();
      await t.add('a');
      await t.settings.set({ onlyWhileCharging: true });
      t.power.set({ charging: true });
      t.handle();
      t.pipeline.holdDrains(true);
      t.lockedSync.setWindowKind('worker');
      await t.lockedSync.begin(card('x'));
      await flush();
      expect(t.order).toContain('kick');
      expect(t.calls('schedule')).toEqual([]);
      expect(t.calls('end')).toEqual([]);
    });

    const chargingCardUp = async (t: ReturnType<typeof setup>) => {
      await t.settings.set({ onlyWhileCharging: true });
      t.power.set({ charging: false });
      t.handle();
      await flush();
      t.setAppState('background');
      await flush();
      expect(t.calls('end').at(-1)).toMatchObject({ card: waitingCard });
    };

    it('Host_Android_SettingOffReplacesChargingCardAndSchedulesWifi', async () => {
      const t = setup({ appState: 'active' });
      await t.add('a', 'waiting_network');
      await chargingCardUp(t);
      await t.settings.set({ onlyWhileCharging: false });
      await flush();
      expect(t.calls('end').at(-1)).toMatchObject({ card: { text: 'Waiting' }, lingerMs: 0 });
      expect(t.calls('schedule').at(-1)).toEqual({
        method: 'schedule',
        reason: 'wifi',
        delayMs: 1000,
      });
    });

    it('Host_Android_EverythingSyncedInFrontRemovesChargingCard', async () => {
      const t = setup({ appState: 'active' });
      const a = await t.add('a');
      await t.settings.set({ onlyWhileCharging: true });
      t.power.set({ charging: false });
      t.handle();
      await flush();
      t.lockedSync.emit('window', { state: 'open', kind: 'worker' });
      await flush();
      expect(t.calls('end').at(-1)).toMatchObject({ card: waitingCard });
      await t.repo.update(a.id, { stage: 'uploaded' });
      await flush();
      expect(t.calls('end').at(-1)).toEqual({ method: 'end', card: null, lingerMs: 0 });
    });

    it('Host_Android_ComingToFrontRemovesChargingCard', async () => {
      const t = setup({ appState: 'active' });
      await t.add('a');
      await chargingCardUp(t);
      t.setAppState('active');
      await flush();
      expect(t.calls('end').at(-1)).toEqual({ method: 'end', card: null, lingerMs: 0 });
    });

    it('Host_Ios_OnlyWhileChargingSchedulesNothing', async () => {
      const t = setup({ platform: 'ios', appState: 'active' });
      await t.add('a');
      await t.settings.set({ onlyWhileCharging: true });
      t.power.set({ charging: false });
      t.handle();
      await flush();
      t.setAppState('background');
      await flush();
      expect(t.calls('schedule')).toEqual([]);
      expect(t.calls('end')).toEqual([]);
    });
  });

  describe('stalled windows', () => {
    const later = { method: 'schedule', reason: 'later', delayMs: 60_000 };
    const closeAtLimit = async (t: ReturnType<typeof setup>) => {
      t.lockedSync.emit('window', { state: 'closed', kind: 'worker', reason: 'limit' });
      await flush();
    };
    const openWindow = async (t: ReturnType<typeof setup>) => {
      t.pipeline.holdDrains(true);
      await t.lockedSync.begin(card('x'));
      await flush();
    };

    it('Host_Android_TwoStalledLimitClosesStopRescheduling', async () => {
      const t = setup();
      await t.add('a', 'transcribed');
      t.handle();
      await openWindow(t);
      await closeAtLimit(t);
      expect(t.calls('schedule')).toEqual([later]);
      await openWindow(t);
      await closeAtLimit(t);
      await openWindow(t);
      await closeAtLimit(t);
      expect(t.calls('schedule')).toEqual([later]);
      // The card stays up for the next open or button.
      expect(t.calls('end').at(-1)).toMatchObject({ card: { title: 'ScribeWorks' }, lingerMs: 0 });
    });

    it('Host_Android_HotWindowsAlwaysScheduleLater', async () => {
      const t = setup();
      await t.add('a', 'paused_hot');
      t.thermal.set(true);
      t.handle();
      for (let i = 0; i < 3; i++) {
        await openWindow(t);
        await closeAtLimit(t);
      }
      expect(t.calls('schedule')).toEqual([later, later, later]);
    });

    it('Host_Android_ProgressingWindowKeepsRescheduling', async () => {
      const t = setup();
      const r = await t.add('a', 'transcribed');
      t.handle();
      for (let i = 1; i <= 4; i++) {
        await openWindow(t);
        await t.repo.update(r.id, { progress: i / 10 });
        await closeAtLimit(t);
      }
      expect(t.calls('schedule')).toEqual([later, later, later, later]);
    });

    it('Host_Android_CardActionResetsTheStalledCount', async () => {
      const t = setup();
      await t.add('a', 'transcribed');
      t.handle();
      await openWindow(t);
      await closeAtLimit(t);
      await openWindow(t);
      await closeAtLimit(t);
      expect(t.calls('schedule')).toEqual([later]);
      t.lockedSync.emit('action', { id: 'try_again' });
      await flush();
      await openWindow(t);
      await closeAtLimit(t);
      expect(t.calls('schedule')).toEqual([later, later]);
    });

    it('Host_Android_AppToFrontResetsTheStalledCount', async () => {
      const t = setup();
      await t.add('a', 'transcribed');
      t.handle();
      await openWindow(t);
      await closeAtLimit(t);
      await openWindow(t);
      await closeAtLimit(t);
      t.setAppState('active');
      await flush();
      t.setAppState('background');
      await flush();
      await t.lockedSync.begin(card('x'));
      await flush();
      await closeAtLimit(t);
      expect(
        t.calls('schedule').filter((c) => c.method === 'schedule' && c.reason === 'later'),
      ).toHaveLength(2);
    });
  });
});
