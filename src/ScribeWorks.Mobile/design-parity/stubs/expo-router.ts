import { useEffect } from 'react';
import { harness } from '../harnessState';

const noop = () => undefined;
const router = { push: noop, replace: noop, back: noop, navigate: noop };

export const useRouter = () => router;
export const useLocalSearchParams = () => harness.params;
export const useIsFocused = () => true;

// The harness shows one screen and never navigates: every screen is focused once, on '/'.
export const usePathname = () => '/';

// Runs the effect once the screen is mounted, as a focused screen would.
export const useFocusEffect = (effect: () => void | (() => void)) => useEffect(effect, [effect]);
