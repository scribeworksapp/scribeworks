import { describe, expect, it } from 'vitest';

import { createFakeLockCard } from '../core/recorder/fakeLockCard';
import { createFakeHeadStartSettings } from '../core/headStart/fakeHeadStartSettings';
import type { HeadStartSettings } from '../core/headStart/HeadStartSettings';
import {
  createStoredHeadStartSettings,
  type HeadStartSettingsPort,
} from './storedHeadStartSettings';
import {
  createStoredLockedSyncSettings,
  type StoredLockedSyncSettings,
} from '../lockedSync/storedLockedSyncSettings';
import type { LockedSyncSettingsValue } from '../core/lockedSync/LockedSyncSettings';
import type { HostEnv } from '../lockedSync/host';
import type { ModelStatus, ModelStore } from '../core/transcribe/ModelStore';
import { createFakeModelStore, createFakePowerPolicy } from '../core/transcribe/fakeTranscribe';
import { createFakeThermal } from '../core/transcribe/fakeThermal';
import { createHeadStartRules } from './headStartRules';

const PARAKEET = 'parakeet-tdt-0.6b-int8';
const SENSE_VOICE = 'sense-voice-small';
const WHISPER = 'whisper-small';

function deferred<T = void>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const flush = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function lockedSyncSettings(initial: Partial<LockedSyncSettingsValue> = {}) {
  const settings = createStoredLockedSyncSettings({
    load: async () => initial,
    save: async () => undefined,
  });
  return settings;
}

interface Options {
  platform?: 'android' | 'ios';
  appState?: string;
  whileRecording?: boolean;
  model?: string;
  server?: boolean;
  ramBytes?: number | null;
  settings?: HeadStartSettings;
  lockedSettings?: StoredLockedSyncSettings;
  models?: { whenLoaded?: Promise<void>; status?: ModelStatus };
  serverWillTranscribe?: () => Promise<boolean>;
}

async function setup(options: Options = {}) {
  const platform = options.platform ?? 'android';
  const settings =
    options.settings ??
    createFakeHeadStartSettings({ whileRecording: options.whileRecording ?? true }, platform);
  const locked = options.lockedSettings ?? lockedSyncSettings();

  const base = createFakeModelStore();
  await base.select(options.model ?? PARAKEET);
  const status = { value: options.models?.status ?? 'ready' };
  const modelListeners = new Set<() => void>();
  const models: ModelStore = {
    ...base,
    whenLoaded: () => options.models?.whenLoaded ?? Promise.resolve(),
    state: () => ({ status: status.value, progress: 1 }),
    subscribe(listener) {
      modelListeners.add(listener);
      const removeBase = base.subscribe(listener);
      return () => {
        modelListeners.delete(listener);
        removeBase();
      };
    },
  };

  const lockCard = createFakeLockCard();
  const nativeCalls: boolean[] = [];
  const setLiveCopyEnabled = lockCard.setLiveCopyEnabled.bind(lockCard);
  lockCard.setLiveCopyEnabled = async (enabled) => {
    nativeCalls.push(enabled);
    await setLiveCopyEnabled(enabled);
  };

  const power = createFakePowerPolicy({ level: 0.8, charging: false });
  const thermal = createFakeThermal(false);
  const server = { transcribes: options.server ?? false, asked: 0 };
  const serverListeners = new Set<() => void>();
  const env = { state: options.appState ?? 'active' };
  const memory = { ramBytes: options.ramBytes === undefined ? 8_000_000_000 : options.ramBytes };
  const hostEnv: HostEnv = {
    platform,
    appState: () => env.state,
    onAppState: () => () => undefined,
    onNetwork: () => () => undefined,
    now: () => 0,
  };

  const rules = createHeadStartRules({
    lockCard,
    settings,
    lockedSyncSettings: locked,
    models,
    power,
    thermal,
    get ramBytes() {
      return memory.ramBytes;
    },
    serverWillTranscribe:
      options.serverWillTranscribe ??
      (async () => {
        server.asked++;
        return server.transcribes;
      }),
    onServerChoice(listener) {
      serverListeners.add(listener);
      return () => void serverListeners.delete(listener);
    },
  });
  const stop = rules.start(hostEnv);
  await flush();
  return {
    rules,
    stop,
    settings,
    locked,
    models,
    status,
    modelListeners,
    nativeCalls,
    power,
    thermal,
    server,
    serverListeners,
    env,
    memory,
    async chooseServer(transcribes: boolean) {
      server.transcribes = transcribes;
      serverListeners.forEach((listener) => listener());
      await flush();
    },
  };
}

type Rig = Awaited<ReturnType<typeof setup>>;

// Shows yes, flips only the one condition and shows no, then flips it back and shows yes again.
async function flips(rig: Rig, off: () => Promise<void> | void, on: () => Promise<void> | void) {
  expect(rig.rules.mayRun()).toBe(true);
  await off();
  await flush();
  expect(rig.rules.mayRun()).toBe(false);
  await on();
  await flush();
  expect(rig.rules.mayRun()).toBe(true);
}

describe('Rules: every line of C6 on its own', () => {
  it('Rules_WhenSwitchIsOff_SaysNo', async () => {
    const rig = await setup();
    await flips(
      rig,
      () => rig.settings.set({ whileRecording: false }),
      () => rig.settings.set({ whileRecording: true }),
    );
  });

  it('Rules_WhenModelIsWhisper_SaysNo', async () => {
    const rig = await setup();
    await flips(
      rig,
      () => rig.models.select(WHISPER),
      () => rig.models.select(SENSE_VOICE),
    );
  });

  it('Rules_WhenModelIsNotOnThePhone_SaysNo', async () => {
    const rig = await setup();
    await flips(
      rig,
      () => void (rig.status.value = 'missing'),
      () => void (rig.status.value = 'ready'),
    );
    for (const status of ['downloading', 'failed'] as const) {
      rig.status.value = status;
      expect(rig.rules.mayRun()).toBe(false);
    }
  });

  it('Rules_WhenPhoneHasUnder5GbMemory_SaysNo', async () => {
    const rig = await setup();
    await flips(
      rig,
      () => void (rig.memory.ramBytes = 4_999_999_999),
      () => void (rig.memory.ramBytes = 5_000_000_000),
    );
    rig.memory.ramBytes = null;
    expect(rig.rules.mayRun()).toBe(true);
  });

  it('Rules_WhenServerTranscribes_SaysNo', async () => {
    const rig = await setup();
    await flips(
      rig,
      () => rig.chooseServer(true),
      () => rig.chooseServer(false),
    );
  });

  it('Rules_WhenBatteryUnder20AndNotCharging_SaysNo', async () => {
    const rig = await setup();
    await flips(
      rig,
      () => rig.power.set({ level: 0.19 }),
      () => rig.power.set({ level: 0.2 }),
    );
  });

  it('Rules_WhenBatteryAt10AndCharging_SaysYes', async () => {
    const rig = await setup();
    rig.power.set({ level: 0.1, charging: false });
    expect(rig.rules.mayRun()).toBe(false);
    rig.power.set({ charging: true });
    expect(rig.rules.mayRun()).toBe(true);
    rig.power.set({ charging: false });
    expect(rig.rules.mayRun()).toBe(false);
  });

  it('Rules_WhenPhoneIsHot_SaysNo', async () => {
    const rig = await setup();
    await flips(
      rig,
      () => rig.thermal.set(true),
      () => rig.thermal.set(false),
    );
  });

  it('Rules_WhenOnlyWhileChargingAndUnplugged_SaysNo', async () => {
    const rig = await setup();
    await flips(
      rig,
      () => rig.locked.set({ onlyWhileCharging: true }),
      () => rig.power.set({ charging: true }),
    );
    await rig.power.set({ charging: false });
    expect(rig.rules.mayRun()).toBe(false);
    await rig.locked.set({ onlyWhileCharging: false });
    expect(rig.rules.mayRun()).toBe(true);
  });

  it('Rules_WhenAndroidInBackgroundAndNotWhileLocked_SaysNo', async () => {
    const rig = await setup({ platform: 'android', appState: 'background' });
    await flips(
      rig,
      () => rig.locked.set({ transcribeWhileLocked: false }),
      () => rig.locked.set({ transcribeWhileLocked: true }),
    );
    rig.env.state = 'active';
    await rig.locked.set({ transcribeWhileLocked: false });
    expect(rig.rules.mayRun()).toBe(true);
    rig.env.state = 'inactive';
    expect(rig.rules.mayRun()).toBe(true);
  });

  it('Rules_WhenAndroidStateIsUnknown_CountsItAsOpen', async () => {
    const rig = await setup({ platform: 'android', appState: 'unknown' });
    await rig.locked.set({ transcribeWhileLocked: false });
    expect(rig.rules.mayRun()).toBe(true);
    rig.env.state = 'background';
    expect(rig.rules.mayRun()).toBe(false);
  });

  it('Rules_WhenIphoneIsInactive_SaysNo', async () => {
    const rig = await setup({ platform: 'ios', appState: 'active' });
    await flips(
      rig,
      () => void (rig.env.state = 'inactive'),
      () => void (rig.env.state = 'active'),
    );
  });

  it('Rules_WhenIphoneIsInBackground_SaysNoEvenWhenWhileLockedIsOn', async () => {
    const rig = await setup({ platform: 'ios', appState: 'active' });
    expect(rig.locked.get().transcribeWhileLocked).toBe(true);
    await flips(
      rig,
      () => void (rig.env.state = 'background'),
      () => void (rig.env.state = 'active'),
    );
  });
});

describe('Rules: before the settings and the server have answered', () => {
  it('Rules_BeforeTheServerAnswer_SaysNo', async () => {
    const answer = deferred<boolean>();
    const rig = await setup({ serverWillTranscribe: () => answer.promise });
    expect(rig.rules.mayRun()).toBe(false);
    expect(rig.nativeCalls).toEqual([]);
    answer.resolve(false);
    await flush();
    expect(rig.rules.mayRun()).toBe(true);
    expect(rig.nativeCalls).toEqual([true]);
  });

  it('Rules_BeforeTheHeadStartSettingsHaveLoaded_SaysNo', async () => {
    const load = deferred<{ whileRecording: boolean }>();
    const port: HeadStartSettingsPort = { load: () => load.promise, save: async () => undefined };
    const stored = createStoredHeadStartSettings(port, 'android');
    const rig = await setup({ settings: stored });
    expect(rig.rules.mayRun()).toBe(false);
    load.resolve({ whileRecording: true });
    await flush();
    expect(rig.rules.mayRun()).toBe(true);
  });

  it('Rules_BeforeTheLockedSyncSettingsHaveLoaded_SaysNo', async () => {
    const load = deferred<Partial<LockedSyncSettingsValue>>();
    const stored = createStoredLockedSyncSettings({
      load: () => load.promise,
      save: async () => undefined,
    });
    const base = await setup({ lockedSettings: stored });
    expect(stored.get().onlyWhileCharging).toBe(false);
    expect(base.rules.mayRun()).toBe(false);
    load.resolve({ onlyWhileCharging: true });
    await flush();
    expect(base.rules.mayRun()).toBe(false);
    base.power.set({ charging: true });
    expect(base.rules.mayRun()).toBe(true);
  });

  it('Rules_BeforeTheModelsHaveLoaded_SaysNo', async () => {
    const loading = deferred();
    const rig = await setup({ models: { whenLoaded: loading.promise } });
    expect(rig.rules.mayRun()).toBe(false);
    expect(rig.nativeCalls).toEqual([]);
    loading.resolve();
    await flush();
    expect(rig.rules.mayRun()).toBe(true);
  });

  it('Rules_BeforeStart_SaysNo', async () => {
    const rig = await setup();
    rig.stop();
    expect(rig.rules.mayRun()).toBe(false);
  });

  it('Rules_AtLaunchWhenOn_NeverTurnsTheCopyOff', async () => {
    const load = deferred<{ whileRecording: boolean }>();
    const loadedModels = deferred();
    const answer = deferred<boolean>();
    const stored = createStoredHeadStartSettings(
      { load: () => load.promise, save: async () => undefined },
      'android',
    );
    const rig = await setup({
      settings: stored,
      models: { whenLoaded: loadedModels.promise },
      serverWillTranscribe: () => answer.promise,
    });
    expect(stored.get()).toEqual({ whileRecording: false });

    loadedModels.resolve();
    answer.resolve(false);
    await flush();
    expect(rig.nativeCalls).toEqual([]);

    load.resolve({ whileRecording: true });
    await flush();
    expect(rig.nativeCalls).toEqual([true]);
  });

  it('Rules_WhenTheFirstServerReadFails_SaysNoAndKeepsTheCopyOff', async () => {
    const rig = await setup({
      serverWillTranscribe: async () => {
        throw new Error('offline');
      },
    });
    expect(rig.rules.mayRun()).toBe(false);
    expect(rig.nativeCalls).toEqual([false]);
  });
});

describe('Rules: native switch', () => {
  it('Rules_WhenServerTranscriptionIsSwitched_ChangesTheCopy', async () => {
    const rig = await setup();
    expect(rig.nativeCalls).toEqual([true]);

    await rig.chooseServer(true);
    expect(rig.nativeCalls).toEqual([true, false]);

    await rig.chooseServer(false);
    expect(rig.nativeCalls).toEqual([true, false, true]);
  });

  it('Rules_WhenModelBecomesWhisper_TurnsTheCopyOff', async () => {
    const rig = await setup();
    expect(rig.nativeCalls).toEqual([true]);

    await rig.models.select(WHISPER);
    await flush();
    expect(rig.nativeCalls).toEqual([true, false]);

    await rig.models.select(PARAKEET);
    await flush();
    expect(rig.nativeCalls).toEqual([true, false, true]);
  });

  it('Rules_WhenSwitchIsChangedInSettings_ChangesTheCopy', async () => {
    const rig = await setup();
    await rig.settings.set({ whileRecording: false });
    await flush();
    expect(rig.nativeCalls).toEqual([true, false]);
    await rig.settings.set({ whileRecording: true });
    await flush();
    expect(rig.nativeCalls).toEqual([true, false, true]);
  });

  it('Rules_WhenSwitchIsOffAtLaunch_TellsNativeOffOnce', async () => {
    const rig = await setup({ whileRecording: false });
    expect(rig.nativeCalls).toEqual([false]);
  });

  it('Rules_WhenPhoneHasLittleMemory_KeepsTheCopyOff', async () => {
    const rig = await setup({ ramBytes: 4_000_000_000 });
    expect(rig.nativeCalls).toEqual([false]);
  });

  it('Rules_WhenOnlyBatteryHeatLockOrAppStateChange_NeverCallsNative', async () => {
    const rig = await setup();
    expect(rig.nativeCalls).toEqual([true]);

    rig.power.set({ level: 0.05, charging: false });
    rig.thermal.set(true);
    await rig.locked.set({ onlyWhileCharging: true });
    await rig.locked.set({ transcribeWhileLocked: false });
    rig.env.state = 'background';
    await rig.rules.refresh();
    await rig.models.select(SENSE_VOICE);
    await flush();

    expect(rig.rules.mayRun()).toBe(false);
    expect(rig.nativeCalls).toEqual([true]);
  });

  it('Rules_WhenNativeFailsToTakeTheSwitch_TriesAgainOnTheNextChange', async () => {
    const rig = await setup();
    expect(rig.nativeCalls).toEqual([true]);
    rig.stop();

    const failing = createFakeLockCard();
    const calls: boolean[] = [];
    let fail = true;
    failing.setLiveCopyEnabled = async (enabled) => {
      calls.push(enabled);
      if (fail) throw new Error('native down');
    };
    const settings = createFakeHeadStartSettings({ whileRecording: true });
    const second = createHeadStartRules({
      lockCard: failing,
      settings,
      lockedSyncSettings: lockedSyncSettings(),
      models: rig.models,
      power: rig.power,
      thermal: rig.thermal,
      ramBytes: null,
      serverWillTranscribe: async () => false,
      onServerChoice: () => () => undefined,
    });
    second.start({
      platform: 'android',
      appState: () => 'active',
      onAppState: () => () => undefined,
      onNetwork: () => () => undefined,
      now: () => 0,
    });
    await flush();
    expect(calls).toEqual([true]);

    fail = false;
    await rig.models.select(SENSE_VOICE);
    await settings.set({ whileRecording: true });
    await second.refresh();
    expect(calls).toEqual([true, true]);
  });
});

describe('Rules: refresh', () => {
  it('Rules_WhenRefreshFails_KeepsTheLastAnswer', async () => {
    let calls = 0;
    let failing = false;
    const rig = await setup({
      serverWillTranscribe: async () => {
        calls++;
        if (failing) throw new Error('offline');
        return false;
      },
    });
    expect(rig.rules.mayRun()).toBe(true);

    failing = true;
    await expect(rig.rules.refresh()).resolves.toBeUndefined();
    expect(calls).toBe(2);
    expect(rig.rules.mayRun()).toBe(true);
    expect(rig.nativeCalls).toEqual([true]);
  });

  it('Rules_WhenRefreshFailsAfterServerSaidYes_KeepsSayingNo', async () => {
    let failing = false;
    const rig = await setup({
      serverWillTranscribe: async () => {
        if (failing) throw new Error('offline');
        return true;
      },
    });
    expect(rig.rules.mayRun()).toBe(false);
    failing = true;
    await rig.rules.refresh();
    expect(rig.rules.mayRun()).toBe(false);
  });

  it('Rules_WhenTheBatteryReadFails_RefreshStillResolves', async () => {
    const rig = await setup();
    let attempts = 0;
    rig.power.refresh = async () => {
      attempts++;
      throw new Error('no battery');
    };
    await expect(rig.rules.refresh()).resolves.toBeUndefined();
    expect(attempts).toBe(1);
    expect(rig.rules.mayRun()).toBe(true);
  });

  it('Rules_Refresh_ReadsTheBatteryAndAsksTheServer', async () => {
    const rig = await setup();
    let reads = 0;
    rig.power.refresh = async () => void reads++;
    const asked = rig.server.asked;
    await rig.rules.refresh();
    expect(reads).toBe(1);
    expect(rig.server.asked).toBe(asked + 1);
  });

  it('Rules_WhenRefreshComesAfterStop_NeverCallsNative', async () => {
    const rig = await setup();
    rig.stop();
    await rig.settings.set({ whileRecording: false });
    await rig.rules.refresh();
    await flush();
    expect(rig.nativeCalls).toEqual([true]);
  });

  it('Rules_WhenServerAnswersOutOfOrder_KeepsTheNewestQuestion', async () => {
    const first = deferred<boolean>();
    const second = deferred<boolean>();
    const answers = [Promise.resolve(false), first.promise, second.promise];
    let next = 0;
    const rig = await setup({ serverWillTranscribe: () => answers[next++] });
    expect(rig.rules.mayRun()).toBe(true);

    const slow = rig.rules.refresh();
    const fast = rig.rules.refresh();
    second.resolve(false);
    await fast;
    first.resolve(true);
    await slow;
    expect(rig.rules.mayRun()).toBe(true);
  });
});

describe('Rules: start', () => {
  it('Rules_WhenStopped_RemovesEveryListener', async () => {
    const settingsListeners = new Set<() => void>();
    const base = createFakeHeadStartSettings({ whileRecording: true });
    const settings: HeadStartSettings = {
      ...base,
      subscribe(listener) {
        settingsListeners.add(listener);
        const remove = base.subscribe(listener);
        return () => {
          settingsListeners.delete(listener);
          remove();
        };
      },
    };
    const rig = await setup({ settings });
    expect(settingsListeners.size).toBe(1);
    expect(rig.modelListeners.size).toBe(1);
    expect(rig.serverListeners.size).toBe(1);

    rig.stop();
    expect(settingsListeners.size).toBe(0);
    expect(rig.modelListeners.size).toBe(0);
    expect(rig.serverListeners.size).toBe(0);

    await settings.set({ whileRecording: false });
    await rig.chooseServer(true);
    expect(rig.nativeCalls).toEqual([true]);
  });

  it('Rules_WhenStoppedBeforeTheAnswers_NeverCallsNative', async () => {
    const answer = deferred<boolean>();
    const rig = await setup({ serverWillTranscribe: () => answer.promise });
    rig.stop();
    answer.resolve(false);
    await flush();
    expect(rig.nativeCalls).toEqual([]);
    expect(rig.rules.mayRun()).toBe(false);
  });
});
