import { useEffect } from 'react';
import { harness } from '../harnessState';

const noop = () => undefined;
const router = { push: noop, replace: noop, back: noop, navigate: noop };

export const useRouter = () => router;
export const useLocalSearchParams = () => harness.params;

// Runs the effect once the screen is mounted, as a focused screen would.
export const useFocusEffect = (effect: () => void | (() => void)) => useEffect(effect, [effect]);
