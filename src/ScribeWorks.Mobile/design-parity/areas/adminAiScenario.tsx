import { AiProviderStep } from '../../src/setup/steps/AiProviderStep';

// P10 as the mock-up draws it: step 5 of 7 in the admin run.
export default function AdminAiScenario() {
  return (
    <AiProviderStep
      mode="first"
      progress={{ index: 4, count: 7 }}
      next={() => undefined}
      skip={() => undefined}
      close={() => undefined}
    />
  );
}
