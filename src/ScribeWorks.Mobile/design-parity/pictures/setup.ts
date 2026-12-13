// The first-run setup pictures. They base on areas/setup-*.ts, admin-ai.ts and admin-join.ts, with the sample people.
// The area files are read in plain Node, so the app's modules load lazily, when a scenario is seeded or drawn.
import { createElement, lazy, Suspense, type ComponentType } from 'react';
import type { Services } from '../../src/services/Services';
import type { SetupState } from '../../src/core/setup/types';
import type { StepBodyProps } from '../../src/setup/stepTypes';
import type { Scenario } from '../scenario';

const noop = () => undefined;
const frame = () => new Promise((resolve) => setTimeout(resolve, 60));

// A wizard step drawn as the wizard does, at step `index` + 1 of `count`.
function step(
  load: () => Promise<ComponentType<StepBodyProps>>,
  index: number,
  count: number,
  seed: () => Promise<Partial<Services>>,
): Scenario {
  const Step = lazy(async () => ({ default: await load() }));
  return {
    Screen: () =>
      createElement(
        Suspense,
        { fallback: null },
        createElement(Step, {
          mode: 'first',
          progress: { index, count },
          next: noop,
          skip: noop,
          close: noop,
        }),
      ),
    seed,
    // React holds back a lazy screen's first drawing, so load the step before the page says it is ready.
    after: async () => {
      await load();
      await frame();
      await frame();
    },
  };
}

// Alex on the first run: the welcome step has been seen, nothing else.
async function firstRun(extra: Partial<Services> = {}): Promise<Partial<Services>> {
  const [{ seedSession }, { createFakeSetupStore }, { createFakeAdminSetupApi }] =
    await Promise.all([
      import('./sample'),
      import('../../src/core/setup/fakeSetupStore'),
      import('../../src/core/admin/fakeAdminSetupApi'),
    ]);
  return {
    ...seedSession(),
    setup: createFakeSetupStore({ seen: false, steps: { welcome: 'done' } }),
    adminSetup: createFakeAdminSetupApi(),
    ...extra,
  };
}

// Nothing downloaded yet; English and Thai on, as a person in Bangkok would pick.
async function seedLanguages(): Promise<Partial<Services>> {
  const [{ seedSpeech }, first] = await Promise.all([import('../seeds'), firstRun()]);
  const speech = await seedSpeech(
    [
      { code: 'en', on: true },
      { code: 'th', on: true },
    ],
    'whisper-small',
    [],
  );
  return { ...first, models: speech.models };
}

async function seedPermissions(): Promise<Partial<Services>> {
  const { createFakePermissions } = await import('../../src/core/permissions/fakePermissions');
  return firstRun({
    permissions: createFakePermissions({
      microphone: 'allowed',
      notifications: 'ask',
      background: 'ask',
    }),
  });
}

// The Done step: the model is still downloading and both server steps are already set.
async function seedDone(): Promise<Partial<Services>> {
  const [{ createFakeModelStore }, { createFakeAdminSetupApi }] = await Promise.all([
    import('../../src/core/transcribe/fakeTranscribe'),
    import('../../src/core/admin/fakeAdminSetupApi'),
  ]);
  const models = createFakeModelStore();
  await models.setLanguages([
    { code: 'en', on: true },
    { code: 'th', on: true },
  ]);
  models.state = () => ({ status: 'downloading', progress: 0.42 });
  return firstRun({
    models,
    adminSetup: createFakeAdminSetupApi({
      setup: {
        aiProvider: { show: false, reason: 'configured', providerName: 'OpenRouter' },
        whoCanJoin: { show: false, reason: 'configured' },
      },
    }),
  });
}

const coreDone: SetupState['steps'] = {
  welcome: 'done',
  languages: 'done',
  'speech-model': 'done',
  permissions: 'done',
  upload: 'done',
  done: 'done',
};

// The Recordings list with the Finish setting up card: the core steps are done and the four optional ones wait.
async function seedCard(): Promise<Partial<Services>> {
  const [{ createFakeSetupStore }, { createFakePermissions }, { createFakeModelStore }, sample] =
    await Promise.all([
      import('../../src/core/setup/fakeSetupStore'),
      import('../../src/core/permissions/fakePermissions'),
      import('../../src/core/transcribe/fakeTranscribe'),
      import('./sample'),
    ]);
  return {
    ...(await sample.seedRecordings()),
    ...sample.seedSession(),
    setup: createFakeSetupStore({ steps: coreDone }),
    permissions: createFakePermissions({ microphone: 'allowed' }),
    models: createFakeModelStore(),
  };
}

let Recordings: ComponentType = () => null;
let Wizard: ComponentType = () => null;

export const scenarios: Record<string, Scenario> = {
  // The wizard's first step, as the whole wizard opens it.
  'pic-setup-welcome': {
    params: { mode: 'first' },
    Screen: () => createElement(Wizard),
    seed: async () => {
      const { SetupScreen } = await import('../../src/screens/setup/SetupScreen');
      Wizard = () => createElement(Suspense, { fallback: null }, createElement(SetupScreen));
      const { createFakeSetupStore } = await import('../../src/core/setup/fakeSetupStore');
      return firstRun({ setup: createFakeSetupStore({ seen: false, steps: {} }) });
    },
  },
  'pic-setup-languages': step(
    async () => (await import('../../src/setup/steps/LanguagesStep')).LanguagesStep,
    1,
    8,
    seedLanguages,
  ),
  'pic-setup-speech-model': step(
    async () => (await import('../../src/setup/steps/SpeechModelStep')).SpeechModelStep,
    2,
    8,
    seedLanguages,
  ),
  'pic-setup-permissions': step(
    async () => (await import('../../src/setup/steps/PermissionsStep')).PermissionsStep,
    3,
    8,
    seedPermissions,
  ),
  'pic-setup-upload': step(
    async () => (await import('../../src/setup/steps/UploadStep')).UploadStep,
    4,
    8,
    firstRun,
  ),
  'pic-setup-ai-provider': step(
    async () => (await import('../../src/setup/steps/AiProviderStep')).AiProviderStep,
    5,
    8,
    firstRun,
  ),
  'pic-setup-who-can-join': step(
    async () => (await import('../../src/setup/steps/WhoCanJoinStep')).WhoCanJoinStep,
    6,
    8,
    async () => {
      const { createFakeAdminSetupApi } = await import('../../src/core/admin/fakeAdminSetupApi');
      return firstRun({
        adminSetup: createFakeAdminSetupApi({
          signUp: { mode: 'approval', allowedDomains: [], modeLocked: false, domainsLocked: false },
        }),
      });
    },
  ),
  'pic-setup-done': step(
    async () => (await import('../../src/setup/steps/DoneStep')).DoneStep,
    7,
    8,
    seedDone,
  ),
  // The sheet the cross opens, over the Languages step: the wizard in first mode, pressed on to that step first.
  'pic-setup-stop': {
    params: { mode: 'first' },
    Screen: () => createElement(Wizard),
    seed: async () => {
      const { SetupScreen } = await import('../../src/screens/setup/SetupScreen');
      Wizard = () => createElement(Suspense, { fallback: null }, createElement(SetupScreen));
      return seedLanguages();
    },
    sheet: {
      ready: 'Stop setting up?',
      open: async (page) => {
        await page.getByTestId('wizard-primary').click();
        await page.getByTestId('wizard-close').click();
      },
    },
  },
  'pic-setup-card': {
    Screen: () => createElement(Recordings),
    seed: async () => {
      const { RecordingsScreen } = await import('../../src/screens/home/RecordingsScreen');
      const { now } = await import('./sample');
      Recordings = () => createElement(RecordingsScreen, { now });
      return seedCard();
    },
    tabBar: 'recordings',
  },
};
