import { createElement, lazy, Suspense } from 'react';
import { scenario } from '../areas/lazy';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

// The home lane's sweeps over states (?live= is a state, not only a number). Names start `stab-states-home-`. Seeds
// import the app lazily: screens.spec.ts loads this file in plain Node.
const live = () => harness.live ?? '';

// Settings › Permissions with a line under it: a row that grows pushes the line.
const Permissions = lazy(async () => {
  const [{ View, Text }, { PermissionsSection }] = await Promise.all([
    import('react-native'),
    import('../../src/screens/settings/sections/PermissionsSection'),
  ]);
  return {
    default: () =>
      createElement(
        View,
        { style: { padding: 16 } },
        createElement(PermissionsSection),
        createElement(Text, { testID: 'below' }, 'Below the permissions'),
      ),
  };
});

// A settings component with a line under it: a block that grows pushes the line.
function lazyBelow(load: () => Promise<Record<string, unknown>>, name: string) {
  const Lazy = lazy(async () => {
    const [{ View, Text }, loaded] = await Promise.all([import('react-native'), load()]);
    const Component = loaded[name] as React.ComponentType;
    return {
      default: () =>
        createElement(
          View,
          { style: { padding: 16 } },
          createElement(Component),
          createElement(Text, { testID: 'below' }, 'Below the block'),
        ),
    };
  });
  return () => createElement(Suspense, { fallback: null }, createElement(Lazy));
}

async function sessionOf(me: {
  name: string;
  email: string;
  state: 'approved' | 'pending';
  isAdmin: boolean;
}) {
  const [{ createFakeSessionStore }, { createFakeAuthHeaderSource }] = await Promise.all([
    import('../../src/core/session/fakeSessionStore'),
    import('../../src/auth/fakeAuthHeaderSource'),
  ]);
  const session = createFakeSessionStore({
    serverUrl: 'https://scribe.example.com',
    secret: 'swd_harness',
    deviceId: 'd1',
    me: { signedIn: true, photoUrl: null, ...me },
  });
  return { session, authHeaders: createFakeAuthHeaderSource(session) };
}

const adminSession = () =>
  sessionOf({ name: 'Priya Shah', email: 'priya@example.com', state: 'approved', isAdmin: true });

// A signed-in phone as `member`, `admin` or `pending`; `stuck` makes every call that needs the sign-in header wait.
async function account(kind: string, stuck: boolean) {
  const base = await sessionOf({
    name: 'Priya Shah',
    email: 'priya@example.com',
    state: kind === 'pending' ? 'pending' : 'approved',
    isAdmin: kind === 'admin',
  });
  return stuck
    ? {
        ...base,
        authHeaders: { ...base.authHeaders, headers: () => new Promise<never>(() => undefined) },
      }
    : base;
}

async function memoryRepo() {
  const [{ createMemoryRepo }, { mockupsDay }] = await Promise.all([
    import('../../src/core/recordings/memoryRepo'),
    import('../seeds'),
  ]);
  let n = 0;
  return {
    mockupsDay,
    repo: createMemoryRepo({
      now: () => `${mockupsDay}T10:48:00+07:00`,
      newId: () => `rec-${++n}`,
    }),
  };
}

// ?live= for the recorder card: `nearby` (idle), `copying:<progress>`, `done` (nothing new left), each with or without
// a battery reading (`-nobattery`).
export const scenarios: Record<string, Scenario> = {
  'stab-states-home-recorder-card': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => async () => {
      const { createFakeNearbyDevicesStore } =
        await import('../../src/core/devices/fakeNearbyDevicesStore');
      const { repo, mockupsDay } = await memoryRepo();
      for (const id of ['a', 'b']) {
        const { recording } = await repo.add(
          s.row(`Note ${id}`, 'mic', 'Phone mic', `${mockupsDay}T08:41:00+07:00`, 60_000, id),
        );
        await repo.update(recording.id, { stage: 'uploaded' });
      }
      const [state, rest] = live().replace('-nobattery', '').split(':');
      const copying = state === 'copying';
      const device = {
        sourceKind: 'plaud' as const,
        id: 'p1',
        name: 'Voice recorder',
        batteryPct: live().endsWith('-nobattery') ? undefined : 64,
        newCount: state === 'done' ? 0 : 3,
        state: copying ? ('copying' as const) : ('idle' as const),
        progress: copying ? Number(rest ?? 0) : 0,
      };
      return { repo, nearbyDevices: createFakeNearbyDevicesStore([device]) };
    },
  }),
  // The Recordings list with recorders paired and, as ?live= says, in range or not: `away`, `away-nocopy` (its background
  // copy is off), `nearby`, `copying:<progress>`, and with a second paired recorder `two-away`, `two-p1` or `two-p2` (that one
  // in range), and `unpaired` (one in range that was never paired, over the paired one that is away).
  'stab-states-home-recorder-away': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => async () => {
      const [{ createFakeNearbyDevicesStore }, { createFakeDeviceSources }] = await Promise.all([
        import('../../src/core/devices/fakeNearbyDevicesStore'),
        import('../../src/core/sources/fakeDeviceSources'),
      ]);
      const { repo, mockupsDay } = await memoryRepo();
      for (const id of ['a', 'b']) {
        const { recording } = await repo.add(
          s.row(`Note ${id}`, 'mic', 'Phone mic', `${mockupsDay}T08:41:00+07:00`, 60_000, id),
        );
        await repo.update(recording.id, { stage: 'uploaded' });
      }
      const deviceSources = createFakeDeviceSources();
      deviceSources.add(s.plaudNote);
      const two = live().startsWith('two-');
      if (two) deviceSources.add({ ...s.plaudNote, id: 'p2', name: 'Desk recorder' });
      if (live() === 'away-nocopy') {
        await deviceSources.get('p1')!.setSettings({ backgroundCopy: false });
      }
      const [state, rest] = live().split(':');
      const near = (id: string, name: string, copying = false) => ({
        sourceKind: 'plaud' as const,
        id,
        name,
        batteryPct: 64,
        newCount: 3,
        state: copying ? ('copying' as const) : ('idle' as const),
        progress: copying ? Number(rest ?? 0) : 0,
      });
      const nearby =
        state === 'nearby' || state === 'copying'
          ? [near('p1', 'Voice recorder', state === 'copying')]
          : state === 'two-p1'
            ? [near('p1', 'Voice recorder')]
            : state === 'two-p2'
              ? [near('p2', 'Desk recorder')]
              : state === 'unpaired'
                ? [near('z9', 'Other recorder')]
                : [];
      return { repo, deviceSources, nearbyDevices: createFakeNearbyDevicesStore(nearby) };
    },
  }),
  // Two rows: the first in the stage of ?live= (`<stage>`, with `+error` (or `+uploaderror`), `+model` for a missing speech model and `+lock` for a
  // recording started from the lock screen), the second always the same, so a first row that grows moves it.
  'stab-states-home-row-stages': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => async () => {
      const [{ createFakeModelStore }, { createFakeSetupStore }, { repo, mockupsDay }] =
        await Promise.all([
          import('../../src/core/transcribe/fakeTranscribe'),
          import('../../src/core/setup/fakeSetupStore'),
          memoryRepo(),
        ]);
      const [stage, ...flags] = live().split('+');
      const { recording } = await repo.add(
        s.row(
          'Quarterly planning with the whole product and design team, part two',
          'plaud',
          'Voice recorder',
          `${mockupsDay}T07:15:00+07:00`,
          3_599_000,
          'a',
        ),
      );
      await repo.update(recording.id, {
        stage: stage as never,
        progress: 0.5,
        ...(flags.includes('error') || flags.includes('uploaderror')
          ? {
              error: {
                stage: flags.includes('uploaderror') ? 'upload' : 'transcribe',
                message: 'Server unreachable',
              },
            }
          : {}),
        ...(flags.includes('lock') ? { startedFrom: 'lockScreen' as const } : {}),
      });
      const second = await repo.add(
        s.row('Voice note', 'mic', 'Phone mic', `${mockupsDay}T06:00:00+07:00`, 60_000, 'b'),
      );
      await repo.update(second.recording.id, { stage: 'uploaded' });
      const models = createFakeModelStore();
      if (flags.includes('model')) models.state = () => ({ status: 'missing', progress: 0 });
      // The card that offers the model's download is its own block (see the card sweep); here it is dismissed.
      return { repo, models, setup: createFakeSetupStore({ cardDismissed: true }) };
    },
  }),
  // The recorder's screen with three rows; ?live= is the state of the first: `next`, `copying:<progress>` or `copied`.
  'stab-states-home-device-rows': scenario({
    screen: (s) => s.PlaudDeviceScreen,
    seed: (s) => async () => {
      const [state, rest] = live().split(':');
      return device(
        s,
        [
          s.item('1', '2026-12-05T10:02:00+07:00', 3_723_000, 1400, state === 'copied'),
          s.item('2', '2026-12-05T07:15:00+07:00', 1_084_000, 8.3),
          s.item('3', '2026-12-04T16:40:00+07:00', 411_000, 3.1),
        ],
        { batteryPct: 64 },
        { storageUsedPct: 18, firmware: '1.7' },
        state === 'copying' ? { state: 'copying', progress: Number(rest) } : undefined,
      );
    },
  }),
  // The same screen as the recorder answers, one more fact at a time: `none`, `nearby` (only the pill), `battery`, `storage`
  // (battery and storage used), `firmware` (all of them, the longest values), `away` (out of range, storage and firmware only).
  'stab-states-home-device-facts': scenario({
    screen: (s) => s.PlaudDeviceScreen,
    seed: (s) => async () => {
      const step = ['none', 'nearby', 'battery', 'storage', 'firmware', 'away'].indexOf(live());
      return device(
        s,
        [s.item('1', '2026-12-05T10:02:00+07:00', 600_000, 5)],
        step >= 1 && step <= 4 ? (step >= 2 ? { batteryPct: 100 } : {}) : undefined,
        {
          ...(step >= 3 || step === 5 ? { storageUsedPct: 100 } : {}),
          ...(step >= 4 ? { firmware: '1.7.123' } : {}),
        },
        undefined,
      );
    },
  }),
  // Settings › Permissions with all three rows in one state: `ask` (Allow), `allowed`, `denied` (Not allowed and Open settings).
  'stab-states-home-permissions': {
    Screen: () => createElement(Suspense, { fallback: null }, createElement(Permissions)),
    seed: async () => {
      const { createFakePermissions } = await import('../../src/core/permissions/fakePermissions');
      const state = live() as 'ask' | 'allowed' | 'denied';
      return {
        permissions: createFakePermissions({
          microphone: state,
          notifications: state,
          background: state,
        }),
      };
    },
  },
  // Settings › Connections: the Agents row as `loaded`, `none` (no agent yet) or `failed`, over the Webhooks row.
  'stab-states-home-agents': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'connections' },
    seed: (s) => async () => {
      const [{ createFakeAgentsApi, fakeAgentsPage }, base] = await Promise.all([
        import('../../src/agents/fakeAgentsApi'),
        s.seedSettingsWithWebhooks(),
      ]);
      const page =
        live() === 'failed'
          ? new Error('offline')
          : live() === 'none'
            ? { ...fakeAgentsPage, agents: [], summaryLabel: null }
            : fakeAgentsPage;
      return { ...base, agents: createFakeAgentsApi(page) };
    },
  }),
  // The Settings list; ?live= is `loading` (every summary read still waiting) or `loaded`.
  'stab-states-home-group-list': scenario({
    screen: (s) => s.SettingsScreen,
    seed: (s) => async () => {
      const [{ createFakeAgentsApi }, base] = await Promise.all([
        import('../../src/agents/fakeAgentsApi'),
        s.seedSettingsWithWebhooks(),
      ]);
      if (live() !== 'loading') return base;
      const never = () => new Promise<never>(() => undefined);
      const { createFakePermissions } = await import('../../src/core/permissions/fakePermissions');
      const { createFakeLockStartSetup } =
        await import('../../src/core/recorder/fakeLockStartSetup');
      const lockStart = createFakeLockStartSetup();
      return {
        ...base,
        agents: { ...createFakeAgentsApi(), get: never },
        webhooks: { ...base.webhooks!, summary: never },
        permissions: { ...createFakePermissions({}), state: never },
        lockStart: { ...lockStart, readiness: never },
      };
    },
  }),
  // Settings › Clean-up: the default mode as `verbatim`, `light` or `polished`.
  'stab-states-home-cleanup': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'cleanup' },
    seed: (s) => async () => {
      const { createFakeRecordingsApi } = await import('../../src/core/upload/fakeUpload');
      const api = createFakeRecordingsApi();
      api.cleanupSettings = {
        ...api.cleanupSettings,
        defaultMode: live() as 'verbatim' | 'light' | 'polished',
      };
      return { ...(await s.seedSignedInWithVocabulary()), api };
    },
  }),
  // The lock-screen start page on Android; ?live= is `notadded`, `added` or `unsupported` (the tile can't be added from the app,
  // reached by tapping Add tile).
  'stab-states-home-lock-start': scenario({
    screen: (s) => s.LockStartScreen,
    seed: (s) => async () => {
      const seeded = await s.seedLockStart('android', { tileAdded: live() === 'added' })();
      const lockStart = seeded.lockStart!;
      return {
        lockStart: { ...lockStart, requestAddTile: async () => 'unsupported' as const },
      };
    },
    after: () => async () => {
      if (live() !== 'unsupported') return;
      await new Promise((resolve) => setTimeout(resolve, 300));
      const add = [...document.querySelectorAll<HTMLElement>('[role="button"]')].find(
        (el) => el.textContent === 'Add tile',
      );
      add?.click();
      await new Promise((resolve) => setTimeout(resolve, 300));
    },
  }),
  // Settings › Recording; ?live= is the lock-screen card read: `pending`, `on` or `off`.
  'stab-states-home-lock-card': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'recording' },
    seed: (s) => async () => {
      const [{ createFakeLockedSync }, base, lock] = await Promise.all([
        import('../../src/core/lockedSync/fakeLockedSync'),
        s.seedSignedIn(),
        s.seedLockStart('android')(),
      ]);
      const lockedSync = createFakeLockedSync();
      return {
        ...base,
        ...lock,
        lockedSync: {
          ...lockedSync,
          cardAllowed: () =>
            live() === 'pending'
              ? new Promise<boolean>(() => undefined)
              : Promise.resolve(live() === 'on'),
        },
      };
    },
  }),
  // Settings › Account & server; ?live= is `member`, `admin`, `pending`, or `busy` (a member who tapped Sign out, which waits on the server).
  'stab-states-home-account': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'account' },
    seed: () => async () => account(live().replace('busy', 'member'), live() === 'busy'),
    after: () => async () => {
      if (live() !== 'busy') return;
      await new Promise((resolve) => setTimeout(resolve, 300));
      document.querySelector<HTMLElement>('[data-testid="account-sign-out"]')?.click();
      await new Promise((resolve) => setTimeout(resolve, 300));
    },
  }),
  // Settings › Account & server; ?live= is the This phone read: `loading` (still waiting), `loaded`, `proxy` (the longer
  // sentence), `failed` (the server refused) or `offline` (no answer at all).
  'stab-states-home-this-phone': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'account' },
    seed: () => async () => {
      window.fetch = async (input) => {
        const path = new URL(String(input)).pathname;
        if (path.endsWith('/auth/options')) {
          return new Response(
            JSON.stringify(
              live() === 'proxy'
                ? { mode: 'proxy', proxy: { name: 'Acme sign-in' } }
                : { mode: 'google' },
            ),
          );
        }
        if (live() === 'loading') return new Promise<Response>(() => undefined);
        if (live() === 'offline') throw new TypeError('offline');
        if (live() === 'failed') return new Response('{}', { status: 500 });
        return new Response(
          JSON.stringify({
            devices: [{ current: true, deviceName: 'Pixel 8', signedInLabel: '5 Dec 2026, 08:02' }],
          }),
        );
      };
      return account('member', false);
    },
  }),
  // The account card at the top of Settings, as `member`, `admin` or `pending`.
  'stab-states-home-account-card': scenario({
    screen: (s) => s.SettingsScreen,
    seed: () => async () => account(live(), false),
  }),
  // Settings › Vocabulary; ?live= is `loading` (the stored copy is still being read) or `loaded`.
  'stab-states-home-vocabulary-row': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'languages' },
    seed: (s) => async () => {
      const base = await s.seedSignedInWithVocabulary();
      const store = base.vocabularyStore!;
      return {
        ...base,
        vocabularyStore: {
          ...store,
          load: () => (live() === 'loading' ? new Promise<never>(() => undefined) : store.load()),
        },
      };
    },
  }),
  // The vocabulary page: ?live= is `loading` (nothing read yet), `synced`, `syncing` (the refresh is still going) or `failed` (it was refused).
  'stab-states-home-vocabulary': scenario({
    screen: (s) => s.VocabularyScreen,
    seed: (s) => async () => {
      const base = await s.seedSignedInWithVocabulary();
      const store = base.vocabularyStore!;
      const never = () => new Promise<never>(() => undefined);
      return {
        ...base,
        vocabularyStore: { ...store, load: live() === 'loading' ? never : store.load },
        syncVocabulary:
          live() === 'syncing'
            ? never
            : live() === 'failed'
              ? async () => {
                  throw new Error('offline');
                }
              : async () => undefined,
      };
    },
  }),
  // Settings › Processing & upload; ?live= is `keep7`, `keep0` (Forever), `custom`, `off` (both switches off) or `locked`.
  'stab-states-home-processing': scenario({
    screen: (s) => s.GroupScreen,
    params: { group: 'processing' },
    seed: (s) => async () => {
      const [{ createFakeUploadSettings }, { createFakeLockedSyncSettings }] = await Promise.all([
        import('../../src/core/upload/fakeUpload'),
        import('../../src/core/lockedSync/fakeLockedSyncSettings'),
      ]);
      const uploadSettings = createFakeUploadSettings();
      const mode = live();
      await uploadSettings.set({
        keepAudioDays: mode === 'keep0' ? 0 : mode === 'custom' ? 45 : 7,
        ...(mode === 'off' ? { uploadAudio: false, useMobileData: false } : {}),
      });
      return {
        ...(await s.seedSignedIn()),
        uploadSettings,
        lockedSyncSettings: createFakeLockedSyncSettings({
          transcribeWhileLocked: mode === 'locked',
          onlyWhileCharging: mode === 'locked',
        }),
      };
    },
  }),
  // Who can join as an admin sees it; ?live= is `approval`, `invite` (the other choice) or `locked` (the server fixes both).
  'stab-states-home-who-can-join': {
    Screen: lazyBelow(
      () => import('../../src/screens/settings/sections/WhoCanJoinSection'),
      'WhoCanJoinSection',
    ),
    seed: async () => {
      const mode = live();
      const base = await adminSession();
      const { createFakeAdminSetupApi } = await import('../../src/core/admin/fakeAdminSetupApi');
      return {
        ...base,
        adminSetup: createFakeAdminSetupApi({
          signUp: {
            mode: mode === 'invite' ? 'invite_only' : 'approval',
            allowedDomains: ['example.com'],
            modeLocked: mode === 'locked',
            domainsLocked: mode === 'locked',
          },
        }),
      };
    },
  },
  // The AI provider form; ?live= is `idle` or `busy` (Check key tapped, the server still checking).
  'stab-states-home-ai-setup': {
    Screen: lazyBelow(
      () => import('../../src/screens/settings/AiProviderSetup'),
      'AiProviderSetup',
    ),
    seed: async () => {
      const { createFakeAdminSetupApi } = await import('../../src/core/admin/fakeAdminSetupApi');
      const adminSetup = createFakeAdminSetupApi();
      if (live() === 'busy') adminSetup.quickAiSetup = () => new Promise<never>(() => undefined);
      return { ...(await adminSession()), adminSetup };
    },
    after: async () => {
      if (live() !== 'busy') return;
      await new Promise((resolve) => setTimeout(resolve, 300));
      const check = [...document.querySelectorAll<HTMLElement>('[role="button"]')].find((el) =>
        el.textContent?.includes('Check key'),
      );
      check?.click();
      await new Promise((resolve) => setTimeout(resolve, 300));
    },
  },
};

// The paired recorder's screen with `items` on it, `nearby` as the radio sees it (undefined: out of range) and `info`
// as the recorder answers.
async function device(
  s: typeof import('../seeds'),
  items: ReturnType<typeof import('../seeds').item>[],
  nearby: { batteryPct?: number } | undefined,
  info: { storageUsedPct?: number; firmware?: string },
  copy: { state: 'copying'; progress: number } | undefined,
) {
  const [{ createFakeNearbyDevicesStore }, { createFakeDeviceSources }] = await Promise.all([
    import('../../src/core/devices/fakeNearbyDevicesStore'),
    import('../../src/core/sources/fakeDeviceSources'),
  ]);
  const real = createFakeDeviceSources();
  const base = real.add(s.plaudNote);
  await base.unlock({ email: 'joel@example.com', password: 'x' });
  const patched = {
    ...base,
    info: async () => info,
    list: async () => items,
  };
  harness.params = { id: s.plaudNote.id };
  return {
    deviceSources: { ...real, list: () => [patched], get: () => patched },
    nearbyDevices: createFakeNearbyDevicesStore(
      nearby
        ? [
            {
              sourceKind: 'plaud' as const,
              id: s.plaudNote.id,
              name: s.plaudNote.name,
              newCount: 3,
              state: 'idle' as const,
              progress: 0,
              ...nearby,
              ...copy,
            },
          ]
        : [],
    ),
  };
}
