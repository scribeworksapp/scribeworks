import type { Services } from '../../src/services/Services';
import type { SetupState } from '../../src/core/setup/types';
import type { Scenario } from '../scenario';
import { scenario } from './lazy';

// The Finish setting up card on Recordings (P7, S3-S5).
export const names = ['p7-the-finish-setting-up-card', 'card-skipped-core-steps'] as const;

const coreDone: SetupState['steps'] = {
  welcome: 'done',
  languages: 'done',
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

export const scenarios: Record<(typeof names)[number], Scenario> = {
  // After a full run of the wizard: the four optional steps, none recommended.
  'p7-the-finish-setting-up-card': scenario({
    screen: (s) => s.recordingsAt1048,
    seed: (s) => () => seedCard(s.seedHome, { steps: coreDone }),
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
