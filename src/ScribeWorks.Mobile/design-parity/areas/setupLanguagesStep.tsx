import { LanguagesStep } from '../../src/setup/steps/LanguagesStep';

// P2 as the wizard draws it: the second of five steps.
export default function LanguagesStepScenario() {
  return (
    <LanguagesStep
      mode="first"
      progress={{ index: 1, count: 5 }}
      next={() => undefined}
      skip={() => undefined}
      close={() => undefined}
    />
  );
}
