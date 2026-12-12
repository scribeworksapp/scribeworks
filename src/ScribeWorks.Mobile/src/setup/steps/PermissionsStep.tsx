import { useMemo } from 'react';
import { Platform, StyleSheet, Text } from 'react-native';
import type { StepContext } from '../../settings/types';
import { space, type, useTheme } from '../../theme';
import type { StepBodyProps } from '../stepTypes';
import { StepSection } from '../StepSection';
import { WizardFrame } from '../WizardFrame';

// P3: the Permissions section, each permission explained before its system prompt (D7). Next works whatever is allowed.
export function PermissionsStep({ mode, progress, next, skip, close }: StepBodyProps) {
  const { colors } = useTheme();
  const step = useMemo<StepContext>(
    () => ({ mode, next, setPrimary: () => undefined }),
    [mode, next],
  );
  const who = Platform.OS === 'ios' ? 'iOS' : 'Android';
  return (
    <WizardFrame
      testID="step-permissions"
      progress={progress}
      eyebrow="Permissions"
      heading={'Let ScribeWorks record and finish the work'}
      intro={`${who} asks you about each one. Here's what each is for first.`}
      primary={{ label: 'Next', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    >
      <StepSection id="permissions" step={step} />
      <Text style={[type.small, styles.note, { color: colors.inkMuted }]}>
        You can change these later in Settings › Recording
      </Text>
    </WizardFrame>
  );
}

const styles = StyleSheet.create({
  note: { paddingHorizontal: space.xs },
});
