import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { BackHandler, View } from 'react-native';
import { coreSequence } from '../../core/setup/sequence';
import type { StepId } from '../../core/setup/types';
import { useServices } from '../../services/ServicesProvider';
import { stepBodies } from '../../setup/stepBodies';
import { StopSetupSheet } from '../../setup/StopSetupSheet';
import { useSetupFactsState } from '../../setup/useSetupFacts';
import { screenTestIds } from '../screenTestIds';

type Mode = 'first' | 'again' | 'single';

// The wizard route (K4), in three modes. The run's steps are picked once, when the facts are ready, and kept (K6, D14).
//   first:  coreSequence with "n of m". The cross and the back gesture ask first (P9); stopping records where it stopped.
//   again:  the same steps showing today's values (S9). The cross just leaves, and skipping records nothing, so the card
//           doesn't change.
//   single: the one step it was opened on (from the card or a Settings row); next and skip go back where it came from.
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
  const [asking, setAsking] = useState(false);

  const sequence = steps.current;
  const id = sequence ? sequence[Math.min(index, sequence.length - 1)] : null;
  const leave = () => (router.canGoBack() ? router.back() : router.replace('/'));

  // The system back gesture does what the cross does.
  const askFirst = mode === 'first' && sequence !== null && !asking;
  useEffect(() => {
    if (!askFirst) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setAsking(true);
      return true;
    });
    return () => sub.remove();
  }, [askFirst]);

  if (!sequence || !id) return <View testID={screenTestIds.setup} style={{ flex: 1 }} />;

  const Body = stepBodies[id];
  const advance = async (outcome: 'done' | 'skipped') => {
    if (mode !== 'again' || outcome === 'done') await setup.setStep(id, outcome);
    if (index + 1 < sequence.length) {
      setIndex(index + 1);
      return;
    }
    if (mode === 'first') await setup.markSeen();
    leave();
  };
  const close = () => {
    if (mode === 'first') setAsking(true);
    else leave();
  };
  const stop = () => {
    setAsking(false);
    void setup.stop(id).then(() => router.replace('/'));
  };
  return (
    <View testID={screenTestIds.setup} style={{ flex: 1 }}>
      <Body
        mode={mode}
        progress={mode === 'single' ? undefined : { index, count: sequence.length }}
        next={() => void advance('done')}
        skip={() => void advance('skipped')}
        close={close}
      />
      {mode === 'first' ? (
        <StopSetupSheet visible={asking} onKeepGoing={() => setAsking(false)} onStop={stop} />
      ) : null}
    </View>
  );
}
