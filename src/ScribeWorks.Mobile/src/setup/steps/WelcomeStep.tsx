import { useSyncExternalStore } from 'react';
import { useServices } from '../../services/ServicesProvider';
import type { StepBodyProps } from '../stepTypes';
import { WizardFrame } from '../WizardFrame';

// TODO: this step's section (drawn through StepSection) and its own buttons replace this placeholder.
export function WelcomeStep({ progress, next, skip, close }: StepBodyProps) {
  const { session } = useServices();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const first = current?.me.name?.split(' ')[0];
  return (
    <WizardFrame
      testID="step-welcome"
      progress={progress}
      heading={first ? `Welcome, ${first}` : 'Welcome'}
      intro="Record on this phone or a voice recorder. ScribeWorks writes the transcript, tidies it up and summarises it on your server."
      primary={{ label: 'Set up', onPress: next }}
      secondary={{ label: 'Not now', onPress: skip }}
      onClose={close}
    />
  );
}
