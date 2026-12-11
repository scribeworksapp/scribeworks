import { useEffect, type ReactNode } from 'react';
import { harness, touch } from '../harnessState';

const noop = () => undefined;
const router = { push: noop, replace: noop, back: noop, navigate: noop };

export const useRouter = () => router;
export const useLocalSearchParams = () => harness.params;
export const useIsFocused = () => true;

// The harness shows one screen and never navigates: every screen is focused once, on '/'.
export const usePathname = () => '/';

// Runs the effect once the screen is mounted, as a focused screen would.
export const useFocusEffect = (effect: () => void | (() => void)) => useEffect(effect, [effect]);

// A route file's `<Stack.Screen options={{ title, headerRight }} />` hands its options to the harness's static nav bar.
type ScreenOptions = { title?: string; headerRight?: () => ReactNode };
function Screen({ options }: { options?: ScreenOptions }) {
  useEffect(() => {
    harness.nav.title = options?.title;
    harness.nav.headerRight = options?.headerRight;
    touch();
  }, [options?.title, options?.headerRight]);
  return null;
}
export const Stack = { Screen };
