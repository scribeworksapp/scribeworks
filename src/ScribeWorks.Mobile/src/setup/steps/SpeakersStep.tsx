import { useMemo } from 'react';
import { Text } from 'react-native';
import type { StepContext } from '../../settings/types';
import { useTheme, type } from '../../theme';
import { StepSection } from '../StepSection';
import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

// The optional "Speakers and your voice" step: the Speakers & voice section, drawn as in Settings (K4).
export function SpeakersStep({ mode, progress, next, skip, close }: StepBodyProps) {
  const { colors } = useTheme();
  // This section sets no primary button of its own, so the step's Done stays.
  const step = useMemo<StepContext>(
    () => ({ mode, next, setPrimary: () => undefined }),
    [mode, next],
  );
  return (
    <WizardFrame
      testID="step-speakers"
      progress={progress}
      eyebrow="Optional"
      heading="Put your name on your lines?"
      primary={{ label: 'Done', onPress: next }}
      secondary={{ label: 'Skip', onPress: skip }}
      onClose={close}
    >
      <Text style={[type.body, { color: colors.inkMuted }]}>
        Finding speakers marks who said what in a recording. A voice profile is optional: it labels
        you as You.
      </Text>
      <StepSection id="speakers" step={step} />
    </WizardFrame>
  );
}
