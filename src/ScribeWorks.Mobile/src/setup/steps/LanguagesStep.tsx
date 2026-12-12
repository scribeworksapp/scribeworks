import { useEffect, useMemo, useRef } from 'react';
import { useModelStore } from '../../screens/settings/sections/modelControls';
import type { StepContext } from '../../settings/types';
import { phoneLanguage } from '../bestModel';
import type { StepBodyProps } from '../stepTypes';
import { StepSection } from '../StepSection';
import { WizardFrame } from '../WizardFrame';

// The languages section. A phone set to a language Whisper has starts on it.
export function LanguagesStep({ mode, progress, next, skip, close }: StepBodyProps) {
  const models = useModelStore();
  const step = useMemo<StepContext>(
    () => ({ mode, next, setPrimary: () => undefined }),
    [mode, next],
  );

  // First run: a phone set to a language Whisper has starts on it (D16). Skip puts Detect back unless it was changed.
  const prePicked = useRef<string | null>(null);
  useEffect(() => {
    if (mode !== 'first' || models.language() !== 'detect') return;
    const code = phoneLanguage(Intl.DateTimeFormat().resolvedOptions().locale);
    if (!code) return;
    prePicked.current = code;
    void models.setLanguage(code);
  }, [mode, models]);

  const onSkip = () => {
    if (prePicked.current !== null && models.language() === prePicked.current) {
      void models.setLanguage('detect');
    }
    skip();
  };

  return (
    <WizardFrame
      testID="step-languages"
      progress={progress}
      eyebrow="Languages"
      heading={'Which languages do you speak in recordings?'}
      primary={{ label: 'Next', onPress: next }}
      secondary={{ label: 'Skip', onPress: onSkip }}
      onClose={close}
    >
      <StepSection id="languages" step={step} />
    </WizardFrame>
  );
}
