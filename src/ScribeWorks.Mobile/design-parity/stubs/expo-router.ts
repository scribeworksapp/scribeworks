import { useEffect } from 'react';
import { harness } from '../harnessState';

const noop = () => undefined;
const router = { push: noop, replace: noop, back: noop, navigate: noop };

export const useRouter = () => router;
export const useLocalSearchParams = () => harness.params;
// The harness shows one screen and never navigates: every screen is focused once, on '/'.
export const usePathname = () => '/';
export const useFocusEffect = (effect: () => void | (() => void)) => useEffect(effect, [effect]);
