import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { BackHandler, Platform, View } from 'react-native';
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

  // The system back gesture does what the cross does. Only while the wizard is in front: back handlers are app-wide, and
  // the Done step opens the Record screen on top of this one.
  // On the last step setup is finished, so back finishes it, the same as "Later".
  const onBack = useRef<() => void>(() => undefined);
  const askFirst = mode === 'first' && sequence !== null && !asking;
  useFocusEffect(
    useCallback(() => {
      if (!askFirst) return;
      const sub = BackHandler.addEventListener('hardwareBackPress', () => {
        onBack.current();
        return true;
      });
      return () => sub.remove();
    }, [askFirst]),
  );

  // First run: the store always knows the step on screen, so a killed app leaves the unreached steps on the card.
  const shown = mode === 'first' ? id : null;
  useEffect(() => {
    if (shown) void setup.stop(shown);
  }, [shown, setup]);

  if (!sequence || !id) return <View testID={screenTestIds.setup} style={{ flex: 1 }} />;

  const Body = stepBodies[id];
  const advance = async (outcome: 'done' | 'skipped') => {
    // "Not now" on Welcome: the person has said no, so stop here without asking.
    if (id === 'welcome' && outcome === 'skipped') {
      if (mode === 'first') {
        await setup.stop('welcome');
        await setup.markSeen();
        router.replace('/');
      } else leave();
      return;
    }
    if (mode !== 'again' || outcome === 'done') await setup.setStep(id, outcome);
    if (index + 1 < sequence.length) {
      setIndex(index + 1);
      return;
    }
    if (mode === 'first') await setup.markSeen();
    leave();
  };
  onBack.current = () => (id === 'done' ? void advance('done') : setAsking(true));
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
        close={Platform.OS === 'ios' && mode === 'single' ? undefined : close}
      />
      {mode === 'first' ? (
        <StopSetupSheet visible={asking} onKeepGoing={() => setAsking(false)} onStop={stop} />
      ) : null}
    </View>
  );
}
