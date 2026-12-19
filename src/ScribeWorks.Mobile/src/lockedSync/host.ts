import type { CardPayload, LockedSyncEvents } from '../../modules/lock-card';
import type { Pipeline } from '../core/pipeline/Pipeline';
import type { LocalRecording } from '../core/recordings/types';
import type { PresenterResult } from '../core/lockedSync/LockCardPresenter';
import { retryStage } from '../screens/recording/segmentLogic';
import type { Services } from '../services/Services';
import { createWindowWork } from './windowWork';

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
  // Removes every listener this host added and forgets the handle, so a runtime can start a fresh host.
  dispose(): void;
}

const UPDATE_EVERY_MS = 1000;
const SYNCED_LINGER_MS = 60_000;
// Android: a window that closed at its limit (a 9 minute worker) or expired, with work left, schedules the next one soon.
// Nothing else does: the presenter only schedules for waiting rows. Short, so a long transcription carries on across windows.
const LIMIT_RESCHEDULE_MS = 60_000;
// Windows in a row that close at their limit with the rows unchanged. One more reschedule would only re-send the same
// bytes every ~10 minutes, so the second one leaves the card waiting for an app open or a card button.
const MAX_STALLED_WINDOWS = 2;

// The presenter owns the card words (C2), but its context has no onlyWhileCharging, so this one card is worded here.
const CHARGING_CARD: CardPayload = {
  title: 'Waits for charging',
  text: 'Carries on when you plug in.',
  progress: null,
  ongoing: false,
  action: null,
};

const handles = new WeakMap<object, LockedSyncHandle>();
const openChecks = new WeakMap<object, () => boolean>();
const noHandle: LockedSyncHandle = {
  windowSettled: async () => undefined,
  dispose: () => undefined,
};

// True while a background window is open in this runtime. PipelineHost asks, so it never gates the pipeline off under it.
export function isWindowOpen(lockedSync: object): boolean {
  return openChecks.get(lockedSync)?.() ?? false;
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
  // One per window: a close cleanup settles the window it closed, never a newer one.
  let win: { done: Deferred; settled: boolean } = { done: deferred(), settled: false };
  // Callers that asked for the next window while none was open.
  const waiters: Deferred[] = [];
  // The close cleanup still running. An open that arrives meanwhile waits for it.
  let cleaning: Promise<void> | null = null;
  let ownPending = false;
  let pendingOpens = 0;
  let stoppedSinceResume = false;
  let lastCardKey = '';
  let armedKey: string | null | undefined;
  // Rows (ids, stages, progress) when the current window began working, and how many limit windows in a row left them as is.
  let openSnapshot = '';
  let stalledSnapshot = '';
  let stalledWindows = 0;
  // True while the "Waits for charging" card is the one the host last posted and nothing has replaced it.
  let chargingCardUp = false;
  const windowWork = createWindowWork();

  const allowed = () => {
    const s = lockedSyncSettings.get();
    if (!s.transcribeWhileLocked) return false;
    if (s.onlyWhileCharging && !power.charging) return false;
    return env.platform !== 'ios' || lockedSync.continuedSupported();
  };

  // Android only: the one reason allowed() fails is Only while charging and the phone is unplugged. iOS syncs on open.
  const waitsForCharging = () => {
    const s = lockedSyncSettings.get();
    return (
      env.platform === 'android' &&
      s.transcribeWhileLocked &&
      s.onlyWhileCharging &&
      !power.charging
    );
  };

  // Posts the silent waiting card and asks for the worker that opens once the phone is plugged in; nothing if no work is left.
  const waitForCharging = async () => {
    const rows = await repo.list();
    const result = present(rows);
    lockedSync.writeWidget(result.widget);
    if (result.phase === 'done') {
      chargingCardUp = false;
      lockedSync.end(null, 0);
      return;
    }
    chargingCardUp = true;
    lockedSync.end(CHARGING_CARD, 0);
    lockedSync.schedule('charging', windowWork.delayAfter(rows, 0));
  };

  // The window that is closing asks for the next one.
  const scheduleNext = (
    schedule: NonNullable<PresenterResult['schedule']>,
    rows: readonly LocalRecording[],
  ) => lockedSync.schedule(schedule.reason, windowWork.delayAfter(rows, schedule.delayMs));

  const snapshot = (rows: readonly LocalRecording[]) =>
    rows.map((r) => `${r.id}:${r.stage}:${r.progress}`).join('|');

  // A window is stalled only when upload work is all that is left: rows in a transcribe stage or paused for heat can
  // change nothing a window could see, and a hot phone must keep getting 'later' so cooling finds a window.
  const uploadWorkOnly = (rows: readonly LocalRecording[]) => {
    if (thermal.hot) return false;
    const work = rows.filter((r) => !['uploaded', 'failed', 'waiting_network'].includes(r.stage));
    return (
      work.length > 0 && work.every((r) => r.stage === 'transcribed' || r.stage === 'uploading')
    );
  };

  const resetStalled = () => {
    stalledWindows = 0;
    stalledSnapshot = '';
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
        stage: retryStage(row.error.stage, row),
        progress: 0,
        error: undefined,
      });
    }
  };

  const sendUpdate = (card: CardPayload) => {
    lastUpdateAt = env.now();
    lockedSync.update(card);
  };

  // Every way a window ends goes through here. `open` and the generation change first, so a drain that is still running
  // sees it is stale and the `closed` event native sends back is ignored.
  const closeWindow = async (cleanup: () => Promise<void>) => {
    const closing = win;
    open = false;
    preparing = false;
    gen++;
    applyGate();
    const run = (async () => {
      try {
        await cleanup();
      } finally {
        // The cleanup's stop() turns the gate off; the app in front needs it back on.
        applyGate();
        if (!closing.settled) {
          closing.settled = true;
          closing.done.resolve();
        }
        // In front nothing else resumes: the app is not about to come back, so reset the stopped stage here. The window
        // is settled first, and a failing resume must not turn the close into a rejection.
        if (inFront && stoppedSinceResume) {
          stoppedSinceResume = false;
          try {
            await pipeline.resume();
            pipeline.kick();
          } catch {
            // The next resume or kick drains it.
          }
        }
      }
    })();
    cleaning = run;
    try {
      await run;
    } finally {
      if (cleaning === run) cleaning = null;
    }
  };

  const endAfterWaiting = async (result: PresenterResult, rows: readonly LocalRecording[]) => {
    stoppedSinceResume = true;
    await pipeline.stop();
    if (result.card) lockedSync.end(result.card, 0);
    else lockedSync.end(null, 0);
    if (result.schedule) scheduleNext(result.schedule, rows);
  };

  const judge = async (myGen: number): Promise<'again' | 'finished'> => {
    const rows = await repo.list();
    if (myGen !== gen) return 'finished';
    const result = present(rows);
    lockedSync.writeWidget(result.widget);
    if (result.phase === 'working') {
      didWork = true;
      if (result.card) sendUpdate(result.card);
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
    await closeWindow(() => endAfterWaiting(result, rows));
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
    // A close cleanup that is still running must finish before this window starts.
    pendingOpens++;
    try {
      while (cleaning) await cleaning;
    } finally {
      pendingOpens--;
    }
    if (open) return;
    open = true;
    gen++;
    const myGen = gen;
    didWork = false;
    budgetUsed = false;
    win = { done: deferred(), settled: false };
    const mine = win;
    for (const w of waiters.splice(0)) void mine.done.promise.then(w.resolve);
    applyGate();
    preparing = true;
    // Stops made from the lock card sit in a native file until drain turns them into rows. The battery is read again
    // because its events don't reach an app in the background.
    await Promise.all([mic.drain(), power.refresh()]);
    if (myGen !== gen) return;
    const foundRows = await repo.list();
    if (myGen !== gen) return;
    windowWork.opened(foundRows);
    if (!allowed()) {
      await closeWindow(async () => {
        if (waitsForCharging()) await waitForCharging();
        else lockedSync.end(null, 0);
      });
      return;
    }
    // Nothing is in flight in this runtime when it was not the app that opened the window.
    if (!inFront && !own) {
      await retryFailedUploads(foundRows);
      await pipeline.resume();
      if (myGen !== gen) return;
    }
    const openRows = await repo.list();
    openSnapshot = snapshot(openRows);
    const result = present(openRows);
    if (myGen !== gen) return;
    if (result.phase === 'done') {
      await closeWindow(async () => lockedSync.end(null, 0));
      return;
    }
    if (result.phase === 'working') didWork = true;
    if (result.card) sendUpdate(result.card);
    preparing = false;
    await drive(myGen);
  };

  // Set before begin(), so the open event counts as ours whenever it arrives; cleared when begin refuses.
  const begin = async (card: CardPayload): Promise<boolean> => {
    ownPending = true;
    try {
      const began = await lockedSync.begin(card);
      if (!began) ownPending = false;
      return began;
    } catch (error) {
      ownPending = false;
      throw error;
    }
  };

  const onClosed = async (reason: LockedSyncEvents['window']['reason']) => {
    if (!open) return;
    if (reason === 'budget') budgetUsed = true;
    await closeWindow(async () => {
      stoppedSinceResume = true;
      await pipeline.stop();
      const rows = await repo.list();
      const result = present(rows);
      lockedSync.writeWidget(result.widget);
      if (result.phase !== 'done' && result.card) lockedSync.end(result.card, 0);
      const atLimit = reason === 'limit' || reason === 'expired';
      if (atLimit && !uploadWorkOnly(rows)) resetStalled();
      else if (atLimit) {
        const after = snapshot(rows);
        // Stalled: this window left the rows exactly as it found them, and as the previous stalled window left them.
        if (after === openSnapshot && (stalledWindows === 0 || after === stalledSnapshot)) {
          stalledWindows++;
          stalledSnapshot = after;
        } else if (after === openSnapshot) {
          stalledWindows = 1;
          stalledSnapshot = after;
        } else resetStalled();
      } else resetStalled();
      if (result.schedule) scheduleNext(result.schedule, rows);
      else if (
        env.platform === 'android' &&
        atLimit &&
        result.phase === 'working' &&
        stalledWindows < MAX_STALLED_WINDOWS
      ) {
        lockedSync.schedule('later', LIMIT_RESCHEDULE_MS);
      }
    });
  };

  // The charging card no longer applies (setting off, nothing left, or the app is in front): replace or clear it, and ask
  // for the right worker, since 'charging' replaced the earlier one under the same unique work name. True when it acted.
  const reconcileCharging = async (): Promise<boolean> => {
    if (!chargingCardUp || open) return false;
    const result = present(await repo.list());
    if (result.phase !== 'done' && waitsForCharging()) return false;
    chargingCardUp = false;
    lockedSync.writeWidget(result.widget);
    if (result.phase === 'done' || !allowed()) {
      lockedSync.end(null, 0);
      return true;
    }
    if (inFront) {
      lockedSync.end(null, 0);
      if (result.schedule) lockedSync.schedule(result.schedule.reason, result.schedule.delayMs);
      return true;
    }
    if (result.phase === 'working' && result.card) {
      if (!(await begin(result.card))) {
        lockedSync.end(null, 0);
        lockedSync.schedule('later', LIMIT_RESCHEDULE_MS);
      }
      return true;
    }
    lockedSync.end(result.card, 0);
    if (result.schedule) lockedSync.schedule(result.schedule.reason, result.schedule.delayMs);
    return true;
  };

  // Android: with the app in front the list says it all, so whatever card an earlier window left behind goes. The host
  // can't know which one is up: Android drops posts above about 5 a second, and the process may have restarted since.
  const clearLeftoverCard = () => {
    if (env.platform === 'android' && !open) lockedSync.end(null, 0);
  };

  const goToFront = async () => {
    inFront = true;
    resetStalled();
    windowWork.reset();
    clearLeftoverCard();
    chargingCardUp = false;
    if (open) {
      await closeWindow(async () => {
        lockedSync.end(null, 0);
        stoppedSinceResume = true;
        await pipeline.stop();
      });
    }
    applyGate();
    // Resume only after the host stopped the pipeline: that is what strands a row in a working stage.
    if (stoppedSinceResume) {
      stoppedSinceResume = false;
      await pipeline.resume();
    }
    pipeline.kick();
  };

  const goToBackground = async () => {
    inFront = false;
    applyGate();
    if (await reconcileCharging()) return;
    const result = present(await repo.list());
    lockedSync.writeWidget(result.widget);
    if (env.platform === 'android' && !open && result.phase === 'working' && allowed()) {
      if (result.card) await begin(result.card);
    } else if (!open && result.phase !== 'done' && waitsForCharging()) {
      chargingCardUp = true;
      lockedSync.end(CHARGING_CARD, 0);
      lockedSync.schedule('charging', 0);
    }
  };

  // Stage changes and new rows: the widget, the iOS arm, and Stop in the app.
  const onRowsChanged = async () => {
    const rows = await repo.list();
    const signature = rows.map((r) => `${r.id}:${r.stage}`).join('|');
    const changed = signature !== seenSignature;
    const ids = new Set(rows.map((r) => r.id));
    const result = present(rows);
    const cardKey = `${result.phase}|${result.card?.title ?? ''}`;
    const cardChanged = cardKey !== lastCardKey;
    lastCardKey = cardKey;
    // Everything synced in front while the charging card was up (a worker window posted it): nothing is left to wait for.
    if (inFront && chargingCardUp && !open && result.phase === 'done') {
      chargingCardUp = false;
      lockedSync.end(null, 0);
    }
    // The throttle never drops the update for a stage, phase or title change.
    if (
      open &&
      result.card &&
      (changed || cardChanged || env.now() - lastUpdateAt >= UPDATE_EVERY_MS)
    ) {
      sendUpdate(result.card);
    }
    if (env.platform === 'ios' && inFront) {
      const wants = result.phase === 'working' && allowed() && result.card;
      const key = wants && result.card ? JSON.stringify(result.card) : null;
      if (key !== armedKey) {
        armedKey = key;
        lockedSync.arm(wants ? result.card : null);
      }
    }
    if (changed) {
      const previous = seenIds;
      seenSignature = signature;
      seenIds = ids;
      lockedSync.writeWidget(result.widget);
      if (env.platform === 'ios' && inFront) {
        const wants = result.phase === 'working' && allowed() && result.card;
        const stopped =
          previous !== null && rows.some((r) => r.stage === 'queued' && !previous.has(r.id));
        if (stopped && wants && !open && result.card) await begin(result.card);
      }
      trigger();
    }
  };

  const cleanups: (() => void)[] = [];
  cleanups.push(repo.subscribe(() => void onRowsChanged()));
  cleanups.push(
    power.subscribe(() => {
      trigger();
      void onRowsChanged();
    }),
  );
  // The native `thermal` event reaches here through this subscription (nativeThermal), so there is no second listener.
  cleanups.push(thermal.subscribe(trigger));
  cleanups.push(session.subscribe(trigger));
  cleanups.push(env.onNetwork(trigger));
  cleanups.push(
    lockedSyncSettings.subscribe(() => {
      void onRowsChanged();
      void reconcileCharging();
    }),
  );
  cleanups.push(
    env.onAppState((state) => {
      if (state === 'background') void goToBackground();
      else if (!inFront) void goToFront();
      else inFront = true;
    }),
  );
  const listen = (subscription: { remove(): void }) => cleanups.push(() => subscription.remove());
  listen(
    lockedSync.addListener('window', (event) => {
      if (event.state === 'open') {
        const own = ownPending;
        ownPending = false;
        void onOpen(own);
      } else void onClosed(event.reason);
    }),
  );
  listen(
    lockedSync.addListener('action', (event) => {
      void (async () => {
        resetStalled();
        windowWork.retryNow();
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
  );

  if (env.appState() === 'active') clearLeftoverCard();
  // Learn the rows already there, so only a row that appears later counts as a Stop in the app.
  void onRowsChanged();

  const handle: LockedSyncHandle = {
    windowSettled() {
      if (open || (pendingOpens === 0 && !win.settled && gen > 0)) return win.done.promise;
      const waiter = deferred();
      waiters.push(waiter);
      return waiter.promise;
    },
    dispose() {
      for (const cleanup of cleanups.splice(0)) cleanup();
      handles.delete(services.lockedSync);
      openChecks.delete(services.lockedSync);
    },
  };
  handles.set(services.lockedSync, handle);
  openChecks.set(services.lockedSync, () => open);
  return handle;
}
