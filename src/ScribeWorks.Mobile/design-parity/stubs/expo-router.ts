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
  // The nav bar reads the latest options on every render. It is told only when the title or the presence of a
  // headerRight changes: an inline headerRight is a new function each render and must not re-render its own screen.
  harness.nav.title = options?.title;
  harness.nav.headerRight = options?.headerRight;
  const hasHeaderRight = options?.headerRight !== undefined;
  useEffect(() => {
    touch();
  }, [options?.title, hasHeaderRight]);
  useEffect(
    () => () => {
      harness.nav.title = undefined;
      harness.nav.headerRight = undefined;
    },
    [],
  );
  return null;
}
export const Stack = { Screen };
