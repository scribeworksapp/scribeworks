import { LanguagesStep } from '../../src/setup/steps/LanguagesStep';

// P2 as the wizard draws it: the second of six steps.
export default function LanguagesStepScenario() {
  return (
    <LanguagesStep
      mode="first"
      progress={{ index: 1, count: 6 }}
      next={() => undefined}
      skip={() => undefined}
      close={() => undefined}
    />
  );
}
