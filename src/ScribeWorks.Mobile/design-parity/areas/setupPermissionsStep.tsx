import { Platform } from 'react-native';
import { PermissionsStep } from '../../src/setup/steps/PermissionsStep';

// P3 as the wizard draws it: the fourth of six steps. The iPhone variant says so before it renders (the harness runs
// on the web, where Platform.OS is "web").
export default function PermissionsStepScenario({ ios }: { ios: boolean }) {
  if (ios) Object.defineProperty(Platform, 'OS', { configurable: true, get: () => 'ios' });
  return (
    <PermissionsStep
      mode="first"
      progress={{ index: 3, count: 6 }}
      next={() => undefined}
      skip={() => undefined}
      close={() => undefined}
    />
  );
}
