import { View } from 'react-native';
import { UploadStorageSection } from '../../src/screens/settings/sections/UploadStorageSection';
import { UploadStep } from '../../src/setup/steps/UploadStep';
import { useTheme } from '../../src/theme';

// P5 as the mock-up draws it: step 5 of 6 in the core run.
export function UploadStepScenario() {
  return (
    <UploadStep
      mode="first"
      progress={{ index: 4, count: 6 }}
      next={() => undefined}
      skip={() => undefined}
      close={() => undefined}
    />
  );
}

// The Upload & storage section on its own, so the sheet's shot doesn't draw another task's rows behind it.
export function UploadSectionScenario() {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, padding: 16, backgroundColor: colors.ground }}>
      <UploadStorageSection />
    </View>
  );
}
