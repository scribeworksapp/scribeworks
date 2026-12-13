import { createElement, type ComponentType } from 'react';
import { scenario } from '../areas/lazy';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

// The record lane's sweeps over states (?live= is a state, not only a number). Names start `stab-states-record-`.
// Seeds import the app lazily: screens.spec.ts loads this file in plain Node.

// What the Record screen can be in: before a tap, a start that has not answered, recording, paused, recording again after a
// pause, saving after Stop.
export const recordStates = ['ready', 'starting', 'recording', 'paused', 'resumed', 'saving'];
// With the language chips (English is on when recording starts): a tap that turns Japanese on. 'chip-off' (English off) and
// 'chip-both' (Japanese on, English off) are drawn too, for the pushes in the report.
export const chipStates = ['recording', 'chip-on'];
// With the chips area drawn before a tap too, every state is swept, and a language picked before Record ('pre-on' stays
// ready, 'pre-run' goes on to record).
export const chipRunStates = ['ready', 'starting', 'recording', 'paused', 'resumed', 'saving'];
export const preStates = ['ready', 'pre-on', 'pre-run', 'recording'];

const frame = (ms = 30) => new Promise((resolve) => setTimeout(resolve, ms));
const click = (selector: string) => document.querySelector<HTMLElement>(selector)?.click();
const never = <T>() => new Promise<T>(() => undefined);

let drive: (() => Promise<void>) | undefined;

async function seedScreen(chips: boolean, saved = 0, cardsOff = false) {
  const [{ createFakeMicSource }, { createFakeCardPermission }, s] = await Promise.all([
    import('../../src/core/recorder/fakeMicSource'),
    import('../../src/core/recorder/fakeCardPermission'),
    import('../seeds'),
  ]);
  const mic = createFakeMicSource();
  const { createMemoryRepo } = await import('../../src/core/recordings/memoryRepo');
  const repo = createMemoryRepo({});
  for (let i = 0; i < saved; i++) {
    await repo.add({
      sourceKind: 'mic',
      sourceName: 'Phone mic',
      externalId: `saved-${i}`,
      title: `Saved ${i}`,
      recordedAt: '2026-12-05T10:00:00+07:00',
      durationMs: 60_000,
      audioUri: `file:///documents/recordings/saved-${i}.m4a`,
      mimeType: 'audio/mp4',
    });
  }
  const live = harness.live ?? 'ready';
  const { MicPermissionError } = await import('../../src/core/recorder/MicSource');
  if (live === 'permission') mic.failNext('start', new MicPermissionError(true));
  if (live === 'error') mic.failNext('start', new Error('The audio device is busy.'));
  if (live === 'starting') mic.start = never;
  if (live === 'saving') mic.stop = never;
  const status = (phase: 'recording' | 'paused') => ({
    phase,
    id: 'harness',
    elapsedMs: 767_000,
    meteringDb: phase === 'recording' ? -30 : null,
    bookmarkCount: 0,
  });
  drive = async () => {
    if (live === 'ready') return;
    await frame();
    if (live.startsWith('pre-')) {
      click('[data-testid="record-languages-ja"]');
      await frame(300);
      if (live === 'pre-on') return;
    }
    click('[aria-label="Record"]');
    await frame();
    if (live !== 'starting' && live !== 'permission' && live !== 'error') {
      if (live === 'resumed') {
        mic.setStatus(status('paused'));
        await frame(150);
      }
      mic.setStatus(status(live === 'paused' ? 'paused' : 'recording'));
      await frame(400);
    }
    if (live.startsWith('chip-')) {
      if (live !== 'chip-off') click('[data-testid="record-languages-ja"]');
      await frame(300);
      if (live !== 'chip-on') click('[data-testid="record-languages-en"]');
      await frame(400);
    }
    if (live === 'title') {
      click('[aria-label="More"]');
      await frame(300);
      click('[aria-label="Name this recording"]');
      await frame(400);
    }
    if (live === 'saving') {
      click('[aria-label="Stop"]');
      await frame(300);
    }
  };
  return {
    mic,
    repo,
    cardPermission: createFakeCardPermission(
      !['banner', 'asking'].includes(live) && !cardsOff,
      live === 'asking',
    ),
    ...(chips
      ? await s.seedLanguages(
          [
            { code: 'en', on: true },
            { code: 'th', on: true },
            { code: 'ja', on: false },
          ],
          'whisper-small',
        )
      : {}),
  };
}

export const scenarios: Record<string, Scenario> = {
  // ?live= is a state of recordStates, with the language chips under the source chip once a recording runs.
  'stab-states-record-chips': scenario({
    screen: (s) => s.RecordScreen,
    seed: () => () => seedScreen(true),
    after: () => () => drive!(),
  }),
  // The chips on a phone with three recordings saved, so the hints are gone.
  'stab-states-record-chips-seasoned': scenario({
    screen: (s) => s.RecordScreen,
    seed: () => () => seedScreen(true, 3),
    after: () => () => drive!(),
  }),
  // The blocks that come whole (?live= banner, title, permission, error): measured for the report, not swept. The banner
  // is the notifications-off line, title the recording title input, permission and error what a failed start shows.
  'stab-states-record-blocks': scenario({
    screen: (s) => s.RecordScreen,
    seed: () => () => seedScreen(false),
    after: () => () => drive!(),
    nav: { title: 'New recording', back: true },
  }),
  // The chips area and the notifications banner together: notifications refused (the banner is there from the start).
  'stab-states-record-chips-banner': scenario({
    screen: (s) => s.RecordScreen,
    seed: () => () => seedScreen(true, 0, true),
    after: () => () => drive!(),
  }),
  'stab-states-record-plain-banner': scenario({
    screen: (s) => s.RecordScreen,
    seed: () => () => seedScreen(false, 0, true),
    after: () => () => drive!(),
  }),
  // The same states on a phone with no languages list.
  'stab-states-record-plain': scenario({
    screen: (s) => s.RecordScreen,
    seed: () => () => seedScreen(false),
    after: () => () => drive!(),
  }),
};

// The voice profile's reading views, in the phases a person can reach (see states-record-read.tsx).
type Harnesses = typeof import('./states-record-read');
let voiceHarness: Harnesses | undefined;
const voiceScenario = (pick: (h: Harnesses) => ComponentType): Scenario => ({
  Screen: () => createElement(pick(voiceHarness!)),
  seed: async () => {
    voiceHarness = await import('./states-record-read');
    return {};
  },
  nav: { title: 'Voice profile' },
});

scenarios['stab-states-record-read'] = voiceScenario((h) => h.ReadHarness);
scenarios['stab-states-record-finishing'] = voiceScenario((h) => h.FinishingHarness);
scenarios['stab-states-record-testit'] = voiceScenario((h) => h.TestItHarness);

// Settings > Speakers & voice, with the Voice profile row in each state the page can be in (?live=): loading, error, and the
// five states of the server's page.
const pageOf: Record<string, string> = {
  ready: 'ready',
  none: 'none',
  off: 'off',
  'needs-consent': 'needs-consent',
  'needs-remake': 'needs-remake',
};
let GroupScreen: typeof import('../../src/screens/settings/GroupScreen').GroupScreen;
scenarios['stab-states-record-voice-row'] = {
  Screen: () => createElement(GroupScreen),
  params: { group: 'speakers' },
  nav: { title: 'Speakers & voice', back: true },
  seed: async () => {
    ({ GroupScreen } = await import('../../src/screens/settings/GroupScreen'));
    const { seedPage } = await import('../scr14/voice');
    const live = harness.live ?? 'ready';
    const services = await seedPage((pageOf[live] ?? 'ready') as 'ready');
    const api = services.voiceProfile!;
    if (live === 'loading') api.page = never;
    if (live === 'error') api.page = () => Promise.reject(new Error('No connection to the server'));
    return services;
  },
};

// The sign-in screen (?live=): idle, an address typed, plain http typed (the refusal line), a sign-in that failed, and the
// signed-out notice. Nothing answers at the typed server, so the failed sign-in is the generic one.
let SignInScreen: typeof import('../../src/screens/signIn/SignInScreen').SignInScreen;
scenarios['stab-states-record-signin'] = {
  Screen: () => createElement(SignInScreen),
  seed: async () => {
    ({ SignInScreen } = await import('../../src/screens/signIn/SignInScreen'));
    harness.params = harness.live === 'notice' ? { notice: 'signed_out' } : {};
    return {};
  },
  after: async () => {
    const live = harness.live ?? 'idle';
    if (live === 'idle' || live === 'notice') return;
    await frame();
    const input = document.querySelector<HTMLInputElement>('[data-testid="sign-in-server-input"]')!;
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    set.call(input, live === 'http' ? 'http://scribe.example.com' : 'localhost:1');
    input.dispatchEvent(new Event('input', { bubbles: true }));
    await frame(200);
    if (live === 'busy') {
      // A server that never answers keeps the sign-in busy.
      window.fetch = () => new Promise<Response>(() => undefined);
      click('[data-testid="sign-in-google"]');
      await frame(300);
    }
    if (live === 'error') {
      click('[data-testid="sign-in-google"]');
      await frame(1500);
    }
  },
};

// Connect a recorder (?live=): looking, none found, one found, picked, the unlock form asked for, connected, and a firmware
// that is not supported.
let PlaudConnectScreen: typeof import('../../src/screens/plaud/PlaudConnectScreen').PlaudConnectScreen;
scenarios['stab-states-record-plaud'] = {
  Screen: () => createElement(PlaudConnectScreen),
  nav: { title: 'Connect a recorder' },
  seed: async () => {
    ({ PlaudConnectScreen } = await import('../../src/screens/plaud/PlaudConnectScreen'));
    const [{ createFakeDeviceDiscovery, createFakeDeviceSources }, s] = await Promise.all([
      import('../../src/core/sources/fakeDeviceSources'),
      import('../seeds'),
    ]);
    const live = harness.live ?? 'scanning';
    const device = live === 'unsupported' ? { ...s.plaudNote, protocolVersion: 30 } : s.plaudNote;
    const deviceDiscovery = createFakeDeviceDiscovery(live === 'none' ? [] : [device]);
    if (live === 'scanning') deviceDiscovery.scan = never;
    const deviceSources = createFakeDeviceSources();
    if (live === 'connected')
      await deviceSources.add(device).unlock({ email: 'joel@example.com', password: 'x' });
    return { deviceDiscovery, deviceSources };
  },
  after: async () => {
    const live = harness.live ?? 'scanning';
    if (!['picked', 'asking', 'connected', 'unsupported'].includes(live)) return;
    await frame(100);
    click('[data-testid="found-p1"]');
    await frame(200);
    if (live === 'asking') {
      click('[aria-label="Sign in to unlock"]');
      await frame(200);
    }
  },
};
