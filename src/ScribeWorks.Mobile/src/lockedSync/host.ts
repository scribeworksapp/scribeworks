import type { CardPayload, LockedSyncEvents } from '../../modules/lock-card';
import type { Pipeline } from '../core/pipeline/Pipeline';
import type { LocalRecording } from '../core/recordings/types';
import type { PresenterResult } from '../core/lockedSync/LockCardPresenter';
import { retryStage } from '../screens/recording/segmentLogic';
import type { Services } from '../services/Services';

// What the host needs from the runtime, so it stays testable without React Native.
export interface HostEnv {
  platform: 'android' | 'ios';
  // 'active', 'inactive', 'background' or 'unknown'.
  appState(): string;
  onAppState(listener: (state: string) => void): () => void;
  onNetwork(listener: () => void): () => void;
  now(): number;
}

// What the host asks of the real pipeline. Narrowed here so this file never imports services/pipeline.ts (which pulls in
// the SQLite repo).
export interface LockedSyncPipeline extends Pipeline {
  setActive(active: boolean): void;
  stop(): Promise<void>;
  idle(): Promise<void>;
}

export function isLockedSyncPipeline(pipeline: Pipeline): pipeline is LockedSyncPipeline {
  return 'setActive' in pipeline && 'stop' in pipeline && 'idle' in pipeline;
}

export interface LockedSyncHandle {
  // Resolves once the current window (or, with none open, the next one) has closed and its cleanup has finished.
  windowSettled(): Promise<void>;
}

const UPDATE_EVERY_MS = 1000;
const SYNCED_LINGER_MS = 60_000;

const handles = new WeakMap<object, LockedSyncHandle>();
const noHandle: LockedSyncHandle = { windowSettled: async () => undefined };

// True while a background window is open in this runtime. PipelineHost asks, so it never gates the pipeline off under it.
export function isWindowOpen(lockedSync: object): boolean {
  const handle = handles.get(lockedSync) as
    (LockedSyncHandle & { isOpen?: () => boolean }) | undefined;
  return handle?.isOpen?.() ?? false;
}

interface Deferred {
  promise: Promise<void>;
  resolve(): void;
}
function deferred(): Deferred {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

// Decides when background windows open and close, gates and kicks the pipeline while one is open, and drives the card and
// the widget. Idempotent per runtime: a second call returns the first one's handle.
export function startLockedSync(services: Services, env: HostEnv): LockedSyncHandle {
  const existing = handles.get(services.lockedSync);
  if (existing) return existing;
  const { pipeline: anyPipeline } = services;
  if (!isLockedSyncPipeline(anyPipeline)) return noHandle;
  const pipeline = anyPipeline;
  const { lockedSync, repo, mic, power, thermal, session, uploadSettings, lockedSyncSettings } =
    services;

  let inFront = env.appState() !== 'background';
  let open = false;
  let gen = 0;
  let didWork = false;
  let budgetUsed = false;
  let driving = false;
  let preparing = false;
  let dirty = false;
  let lastUpdateAt = Number.NEGATIVE_INFINITY;
  let seenSignature: string | null = null;
  let seenIds: Set<string> | null = null;
  let current = deferred();
  let currentSettled = false;
  const waiters: Deferred[] = [];

  const allowed = () => {
    const s = lockedSyncSettings.get();
    if (!s.transcribeWhileLocked) return false;
    if (s.onlyWhileCharging && !power.charging) return false;
    return env.platform !== 'ios' || lockedSync.continuedSupported();
  };

  const serverHost = () => {
    const url = session.get()?.serverUrl;
    return url ? url.replace(/^[a-z]+:\/\//i, '').replace(/[/:?#].*$/, '') : null;
  };

  const present = (rows: readonly LocalRecording[]): PresenterResult =>
    services.lockCardPresenter.present(rows, {
      platform: env.platform,
      useMobileData: uploadSettings.get().useMobileData,
      serverHost: serverHost(),
      signedIn: session.get() !== null,
      hot: thermal.hot,
      battery: power.level,
      charging: power.charging,
      budgetUsed,
      mobileDataOnce: services.mobileDataOnce.ids(),
    });

  const applyGate = () => pipeline.setActive(inFront || open);

  const retryFailedUploads = async (rows: readonly LocalRecording[]) => {
    for (const row of rows) {
      if (row.stage !== 'failed' || row.error?.stage !== 'upload') continue;
      await repo.update(row.id, {
        stage: retryStage(row.error.stage),
        progress: 0,
        error: undefined,
      });
    }
  };

  const settle = () => {
    if (currentSettled) return;
    currentSettled = true;
    current.resolve();
    for (const w of waiters.splice(0)) w.resolve();
  };

  // Every way a window ends goes through here. `open` and the generation change first, so a drain that is still running
  // sees it is stale and the `closed` event native sends back is ignored.
  const closeWindow = async (cleanup: () => Promise<void>) => {
    open = false;
    preparing = false;
    gen++;
    applyGate();
    try {
      await cleanup();
    } finally {
      settle();
    }
  };

  const endAfterWaiting = async (result: PresenterResult) => {
    await pipeline.stop();
    if (result.card) lockedSync.end(result.card, 0);
    else lockedSync.end(null, 0);
    if (result.schedule) lockedSync.schedule(result.schedule.reason, result.schedule.delayMs);
  };

  const judge = async (myGen: number): Promise<'again' | 'finished'> => {
    const rows = await repo.list();
    if (myGen !== gen) return 'finished';
    const result = present(rows);
    lockedSync.writeWidget(result.widget);
    if (result.phase === 'working') {
      didWork = true;
      if (result.card) lockedSync.update(result.card);
      return 'finished';
    }
    if (result.phase === 'done') {
      const worked = didWork;
      await closeWindow(async () => {
        if (worked && result.card) lockedSync.end(result.card, SYNCED_LINGER_MS);
        else lockedSync.end(null, 0);
      });
      return 'finished';
    }
    await closeWindow(() => endAfterWaiting(result));
    return 'finished';
  };

  // One drain at a time. Anything that arrives meanwhile only marks it dirty, and nothing judges until idle() has
  // resolved after the latest kick.
  const drive = async (myGen: number) => {
    if (driving) {
      dirty = true;
      return;
    }
    driving = true;
    try {
      do {
        dirty = false;
        await mic.drain();
        if (myGen !== gen) return;
        pipeline.kick();
        await pipeline.idle();
        if (myGen !== gen) return;
        if (dirty) continue;
        await judge(myGen);
        if (myGen !== gen) return;
      } while (dirty);
    } finally {
      driving = false;
    }
  };

  const trigger = () => {
    if (open && !preparing) void drive(gen);
  };

  const onOpen = async (own: boolean) => {
    if (open) return;
    open = true;
    gen++;
    const myGen = gen;
    didWork = false;
    budgetUsed = false;
    current = deferred();
    currentSettled = false;
    applyGate();
    preparing = true;
    // Stops made from the lock card sit in a native file until drain turns them into rows.
    await mic.drain();
    if (myGen !== gen) return;
    if (!allowed()) {
      await closeWindow(async () => lockedSync.end(null, 0));
      return;
    }
    // Nothing is in flight in this runtime when it was not the app that opened the window.
    if (!inFront && !own) {
      await retryFailedUploads(await repo.list());
      await pipeline.resume();
      if (myGen !== gen) return;
    }
    const result = present(await repo.list());
    if (myGen !== gen) return;
    if (result.phase === 'done') {
      await closeWindow(async () => lockedSync.end(null, 0));
      return;
    }
    if (result.phase === 'working') didWork = true;
    if (result.card) lockedSync.update(result.card);
    preparing = false;
    await drive(myGen);
  };

  let beginning = false;
  const begin = async (card: CardPayload) => {
    beginning = true;
    try {
      await lockedSync.begin(card);
    } finally {
      beginning = false;
    }
  };

  const onClosed = async (reason: LockedSyncEvents['window']['reason']) => {
    if (!open) return;
    if (reason === 'budget') budgetUsed = true;
    await closeWindow(async () => {
      await pipeline.stop();
      const result = present(await repo.list());
      lockedSync.writeWidget(result.widget);
      if (result.phase !== 'done' && result.card) lockedSync.end(result.card, 0);
      if (result.schedule) lockedSync.schedule(result.schedule.reason, result.schedule.delayMs);
    });
  };

  const goToFront = async () => {
    inFront = true;
    if (open) {
      await closeWindow(async () => {
        lockedSync.end(null, 0);
        await pipeline.stop();
      });
    }
    applyGate();
    await pipeline.resume();
    pipeline.kick();
  };

  const goToBackground = async () => {
    inFront = false;
    applyGate();
    const result = present(await repo.list());
    lockedSync.writeWidget(result.widget);
    if (env.platform === 'android' && !open && result.phase === 'working' && allowed()) {
      if (result.card) await begin(result.card);
    }
  };

  // Stage changes and new rows: the widget, the iOS arm, and Stop in the app.
  const onRowsChanged = async () => {
    const rows = await repo.list();
    const signature = rows.map((r) => `${r.id}:${r.stage}`).join('|');
    const changed = signature !== seenSignature;
    const ids = new Set(rows.map((r) => r.id));
    const result = present(rows);
    if (open) {
      const now = env.now();
      if (result.card && now - lastUpdateAt >= UPDATE_EVERY_MS) {
        lastUpdateAt = now;
        lockedSync.update(result.card);
      }
    }
    if (changed) {
      const previous = seenIds;
      seenSignature = signature;
      seenIds = ids;
      lockedSync.writeWidget(result.widget);
      if (env.platform === 'ios' && inFront) {
        const wants = result.phase === 'working' && allowed() && result.card;
        lockedSync.arm(wants ? result.card : null);
        const stopped =
          previous !== null && rows.some((r) => r.stage === 'queued' && !previous.has(r.id));
        if (stopped && wants && !open && result.card) await begin(result.card);
      }
      trigger();
    }
  };

  const unsubscribers: (() => void)[] = [];
  unsubscribers.push(repo.subscribe(() => void onRowsChanged()));
  unsubscribers.push(power.subscribe(trigger));
  unsubscribers.push(thermal.subscribe(trigger));
  unsubscribers.push(session.subscribe(trigger));
  unsubscribers.push(env.onNetwork(trigger));
  unsubscribers.push(lockedSyncSettings.subscribe(() => void onRowsChanged()));
  unsubscribers.push(
    env.onAppState((state) => {
      if (state === 'background') void goToBackground();
      else if (!inFront) void goToFront();
      else inFront = true;
    }),
  );

  const subscriptions = [
    lockedSync.addListener('window', (event) => {
      if (event.state === 'open') void onOpen(beginning);
      else void onClosed(event.reason);
    }),
    lockedSync.addListener('action', (event) => {
      void (async () => {
        const rows = await repo.list();
        if (event.id === 'use_mobile_data') {
          services.mobileDataOnce.allow(
            rows.filter((r) => r.stage === 'waiting_network').map((r) => r.id),
          );
        } else {
          await retryFailedUploads(rows);
        }
        if (open) trigger();
        else pipeline.kick();
      })();
    }),
    lockedSync.addListener('thermal', trigger),
  ];
  void unsubscribers;
  void subscriptions;

  // Learn the rows already there, so only a row that appears later counts as a Stop in the app.
  void onRowsChanged();

  const handle: LockedSyncHandle & { isOpen(): boolean } = {
    isOpen: () => open,
    windowSettled() {
      if (open || (!currentSettled && gen > 0)) return current.promise;
      const waiter = deferred();
      waiters.push(waiter);
      return waiter.promise;
    },
  };
  handles.set(services.lockedSync, handle);
  return handle;
}
