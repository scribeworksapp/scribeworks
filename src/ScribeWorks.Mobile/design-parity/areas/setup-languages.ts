// screens.spec.ts imports the area files in plain Node, so the steps load lazily, in their own file.
import { createElement, lazy, Suspense } from 'react';
import type { Scenario } from '../scenario';

export const names = [
  'm1-wizard-languages-step',
  'm2-wizard-model-step-thai-first',
  'm3-wizard-model-step-only-thai',
  'm4-wizard-model-step-european-languages',
] as const;

const LanguagesStep = lazy(async () => ({
  default: (await import('./setupLanguagesStep')).LanguagesStepScenario,
}));
const ModelStep = lazy(async () => ({
  default: (await import('./setupLanguagesStep')).SpeechModelStepScenario,
}));
const draw = (Step: typeof LanguagesStep) => () =>
  createElement(Suspense, { fallback: null }, createElement(Step));

// The wizard's two steps (M1 to M4), with nothing downloaded yet and setup not finished: on its first visit the model
// step picks the best fit itself.
const seed = (list: [string, boolean][], modelId: string) => async () => {
  const [{ seedSpeech }, { createFakeSetupStore }] = await Promise.all([
    import('../seeds'),
    import('../../src/core/setup/fakeSetupStore'),
  ]);
  return {
    ...(await seedSpeech(
      list.map(([code, on]) => ({ code, on })),
      modelId,
      [],
    )),
    setup: createFakeSetupStore({ seen: false, steps: { welcome: 'done' } }),
  };
};

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'm1-wizard-languages-step': {
    Screen: draw(LanguagesStep),
    seed: seed(
      [
        ['th', true],
        ['en', true],
      ],
      'whisper-small',
    ),
  },
  'm2-wizard-model-step-thai-first': {
    fontScale13: true,
    Screen: draw(ModelStep),
    seed: seed(
      [
        ['th', true],
        ['en', true],
      ],
      'whisper-small',
    ),
  },
  'm3-wizard-model-step-only-thai': {
    Screen: draw(ModelStep),
    seed: seed([['th', true]], 'whisper-small'),
  },
  'm4-wizard-model-step-european-languages': {
    Screen: draw(ModelStep),
    seed: seed(
      [
        ['en', true],
        ['de', true],
      ],
      'whisper-small',
    ),
  },
};
