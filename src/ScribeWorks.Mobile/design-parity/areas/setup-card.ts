import type { Services } from '../../src/services/Services';
import type { SetupState } from '../../src/core/setup/types';
import type { Scenario } from '../scenario';
import { scenario } from './lazy';

// The Finish setting up card on Recordings (P7, S3-S5, M11).
export const names = [
  'p7-the-finish-setting-up-card',
  'm11-finish-setting-up-card',
  'card-skipped-core-steps',
] as const;

const coreDone: SetupState['steps'] = {
  welcome: 'done',
  languages: 'done',
  'speech-model': 'done',
  permissions: 'done',
  upload: 'done',
  done: 'done',
};

// The home list (P2) with the setup store and the phone's facts as each state needs them. The fake setup store defaults
// to a finished setup, so only these scenarios show the card.
async function seedCard(
  home: () => Promise<Partial<Services>>,
  setupState: Partial<SetupState>,
  facts: { micDenied?: boolean; modelFailed?: boolean } = {},
): Promise<Partial<Services>> {
  const [{ createFakeSetupStore }, { createFakePermissions }, { createFakeModelStore }] =
    await Promise.all([
      import('../../src/core/setup/fakeSetupStore'),
      import('../../src/core/permissions/fakePermissions'),
      import('../../src/core/transcribe/fakeTranscribe'),
    ]);
  const models = createFakeModelStore();
  return {
    ...(await home()),
    setup: createFakeSetupStore(setupState),
    permissions: createFakePermissions({ microphone: facts.micDenied ? 'denied' : 'allowed' }),
    models: facts.modelFailed
      ? { ...models, state: () => ({ status: 'failed', progress: 0 }) }
      : models,
  };
}

// The home list with one recording: the test one, still being transcribed.
async function seedTestRecording(s: typeof import('../seeds')): Promise<Partial<Services>> {
  const { createMemoryRepo } = await import('../../src/core/recordings/memoryRepo');
  const repo = createMemoryRepo({ newId: () => 'test-1' });
  const { recording } = await repo.add(
    s.row('Test recording', 'mic', 'Phone mic', `${s.mockupsDay}T10:02:00+07:00`, 30000, 't'),
  );
  await repo.update(recording.id, { stage: 'transcribing' });
  return { repo };
}

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // After a full run of the wizard: the four optional steps, none recommended.
  'p7-the-finish-setting-up-card': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => () => seedCard(s.seedHome, { steps: coreDone }),
    tabBar: 'recordings',
  }),
  // M11: Languages and Speech model skipped, so each is listed on its own; the person's one recording is the test one.
  'm11-finish-setting-up-card': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => () =>
      seedCard(() => seedTestRecording(s), {
        steps: {
          ...coreDone,
          languages: 'skipped',
          'speech-model': 'skipped',
          vocabulary: 'done',
          'quick-start': 'done',
        },
      }),
    tabBar: 'recordings',
  }),
  // Core steps skipped (S3), the model download failed (S4) and the microphone refused (S5): Retry first, then the
  // recommended items, then the optional ones.
  'card-skipped-core-steps': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => () =>
      seedCard(
        s.seedHome,
        {
          steps: {
            welcome: 'done',
            languages: 'skipped',
            permissions: 'skipped',
            upload: 'done',
            done: 'done',
          },
        },
        { micDenied: true, modelFailed: true },
      ),
    tabBar: 'recordings',
  }),
};
