import { useLocalSearchParams, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { View } from 'react-native';
import { coreSequence } from '../../core/setup/sequence';
import type { StepId } from '../../core/setup/types';
import { useServices } from '../../services/ServicesProvider';
import { stepBodies } from '../../setup/stepBodies';
import { useSetupFactsState } from '../../setup/useSetupFacts';
import { screenTestIds } from '../screenTestIds';

type Mode = 'first' | 'again' | 'single';

// The wizard route (K4): walks coreSequence for a first or repeat run, or shows the one step it was opened on. The run's
// steps are picked once, when the facts are ready, and kept (D14).
// TODO: the closing-early screen, the stop point and the test recording replace this minimal flow.
export function SetupScreen() {
  const { setup } = useServices();
  const router = useRouter();
  const params = useLocalSearchParams<{ step?: string; mode?: string }>();
  const mode: Mode = params.mode === 'again' || params.mode === 'single' ? params.mode : 'first';
  const { facts, ready } = useSetupFactsState();
  const steps = useRef<StepId[] | null>(null);
  if (steps.current === null && (mode === 'single' || ready)) {
    steps.current =
      mode === 'single' ? [(params.step as StepId) ?? 'welcome'] : coreSequence(facts);
  }
  const [index, setIndex] = useState(0);

  const sequence = steps.current;
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));
  if (!sequence) return <View testID={screenTestIds.setup} style={{ flex: 1 }} />;

  const id = sequence[Math.min(index, sequence.length - 1)];
  const Body = stepBodies[id];
  const finish = async (outcome: 'done' | 'skipped') => {
    await setup.setStep(id, outcome);
    if (index + 1 < sequence.length) {
      setIndex(index + 1);
      return;
    }
    await setup.markSeen();
    leave();
  };
  return (
    <View testID={screenTestIds.setup} style={{ flex: 1 }}>
      <Body
        mode={mode}
        progress={mode === 'single' ? undefined : { index, count: sequence.length }}
        next={() => void finish('done')}
        skip={() => void finish('skipped')}
        close={() => {
          void (mode === 'first' ? setup.stop(id).then(setup.markSeen) : Promise.resolve()).then(
            leave,
          );
        }}
      />
    </View>
  );
}
