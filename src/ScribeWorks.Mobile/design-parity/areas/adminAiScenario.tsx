import { AiProviderStep } from '../../src/setup/steps/AiProviderStep';

// P10 as the mock-up draws it: step 6 of 8 in the admin run.
export default function AdminAiScenario() {
  return (
    <AiProviderStep
      mode="first"
      progress={{ index: 5, count: 8 }}
      next={() => undefined}
      skip={() => undefined}
      close={() => undefined}
    />
  );
}
