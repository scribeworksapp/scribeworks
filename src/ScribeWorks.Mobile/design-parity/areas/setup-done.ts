import { createElement, lazy, Suspense } from 'react';
import type { Services } from '../../src/services/Services';
import type { Scenario } from '../scenario';

// The wizard's Done step (P6, P12): its scenarios are written here.
export const names = ['p6-done', 'p12-done-for-an-admin'] as const;

// Loaded only when the scenario renders: screens.spec.ts imports this file in plain Node, where the app can't load.
const DoneStep = lazy(async () => {
  const { DoneStep: Step } = await import('../../src/setup/steps/DoneStep');
  const noop = () => undefined;
  return {
    default: ({ count }: { count: number }) =>
      createElement(Step, {
        mode: 'first',
        progress: { index: count - 1, count },
        next: noop,
        skip: noop,
        close: noop,
      }),
  };
});
const draw = (count: number) => () =>
  createElement(Suspense, { fallback: null }, createElement(DoneStep, { count }));

// Signed in, with the model still downloading (S4 shows its progress on this step).
async function seedDone(isAdmin: boolean): Promise<Partial<Services>> {
  const [s, { createFakeSessionStore }, { createFakeModelStore }, { createFakeAdminSetupApi }] =
    await Promise.all([
      import('../seeds'),
      import('../../src/core/session/fakeSessionStore'),
      import('../../src/core/transcribe/fakeTranscribe'),
      import('../../src/core/admin/fakeAdminSetupApi'),
    ]);
  const base = await s.seedSignedIn();
  const session = createFakeSessionStore({
    ...base.session!.get()!,
    me: { ...base.session!.get()!.me, isAdmin },
  });
  const models = createFakeModelStore();
  await models.setLanguages([
    { code: 'en', on: true },
    { code: 'th', on: true },
  ]);
  models.state = () => ({ status: 'downloading', progress: 0.42 });
  return {
    ...base,
    session,
    models,
    adminSetup: createFakeAdminSetupApi({
      setup: {
        aiProvider: { show: false, reason: 'configured', providerName: 'OpenRouter' },
        whoCanJoin: { show: false, reason: 'configured' },
      },
    }),
  };
}

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // P6: what was set, in four lines, with the model download still running.
  'p6-done': { Screen: draw(6), seed: () => seedDone(false) },
  // P12: the same plus the two server lines and the pointer to the web app.
  'p12-done-for-an-admin': { Screen: draw(8), seed: () => seedDone(true) },
};
