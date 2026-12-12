import { useEffect, useMemo, useRef } from 'react';
import { languages } from '../../core/languages/languages';
import { useModelStore } from '../../screens/settings/sections/modelControls';
import type { StepContext } from '../../settings/types';
import type { StepBodyProps } from '../stepTypes';
import { StepSection } from '../StepSection';
import { WizardFrame } from '../WizardFrame';

// The phone's own language as a code of the language table, or null when the table lacks it.
function phoneCode(locale: string): string | null {
  const code = locale.split(/[-_]/)[0].toLowerCase();
  return languages.some((language) => language.code === code) ? code : null;
}

// The languages section. On a first run with an empty list the phone's own language is added and on. Skip puts the
// list back to exactly what it was when the step opened; Next keeps it.
export function LanguagesStep({ mode, progress, next, skip, close }: StepBodyProps) {
  const models = useModelStore();
  const step = useMemo<StepContext>(
    () => ({ mode, next, setPrimary: () => undefined }),
    [mode, next],
  );

  const opened = useRef(models.languages());
  useEffect(() => {
    if (mode !== 'first' || opened.current.length > 0) return;
    const code = phoneCode(Intl.DateTimeFormat().resolvedOptions().locale);
    if (code) void models.setLanguages([{ code, on: true }]);
  }, [mode, models]);

  const onSkip = () => {
    void models.setLanguages(opened.current);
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
