import { LanguagesStep } from '../../src/setup/steps/LanguagesStep';
import { SpeechModelStep } from '../../src/setup/steps/SpeechModelStep';

const noop = () => undefined;

// M1 as the wizard draws it: the second of six steps.
export function LanguagesStepScenario() {
  return (
    <LanguagesStep
      mode="first"
      progress={{ index: 1, count: 6 }}
      next={noop}
      skip={noop}
      close={noop}
    />
  );
}

// M2 to M4: the third of six steps.
export function SpeechModelStepScenario() {
  return (
    <SpeechModelStep
      mode="first"
      progress={{ index: 2, count: 6 }}
      next={noop}
      skip={noop}
      close={noop}
    />
  );
}
