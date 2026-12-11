import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { useHaptics } from './haptics';
import { durations } from './motion';
import { chromeText, radius, size, space, type } from './tokens';
import { useTheme } from './useTheme';

export type ToastOptions = { tone?: 'info' | 'error' };
export type Toaster = { show(text: string, options?: ToastOptions): void };

const visibleMs = 2500; // strips-light.png: "one shared toast above the player, 2.5 s"
const ToastContext = createContext<Toaster | null>(null);

export function useToast(): Toaster {
  const toaster = useContext(ToastContext);
  if (!toaster) throw new Error('useToast needs a ToastProvider (FeedbackRoot mounts one).');
  return toaster;
}

type Shown = { id: number; text: string; tone: 'info' | 'error' };

export function ToastProvider({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const haptics = useHaptics();
  const [shown, setShown] = useState<Shown | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const counter = useRef(0);
  const clear = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => clear, [clear]);
  const show = useCallback(
    (text: string, options?: ToastOptions) => {
      const tone = options?.tone ?? 'info';
      if (tone === 'error') haptics.play('error');
      clear();
      counter.current += 1;
      setShown({ id: counter.current, text, tone });
      timer.current = setTimeout(() => setShown(null), visibleMs);
    },
    [clear, haptics],
  );
  const toaster = useMemo(() => ({ show }), [show]);
  return (
    <ToastContext.Provider value={toaster}>
      {children}
      {shown ? (
        <View pointerEvents="none" style={styles.layer}>
          <Animated.View
            key={shown.id}
            testID="toast"
            entering={FadeIn.duration(durations.fast)}
            exiting={FadeOut.duration(durations.fast)}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={[
              styles.toast,
              { backgroundColor: shown.tone === 'error' ? colors.danger : colors.ink },
            ]}
          >
            <Text style={[styles.text, { color: colors.ground }]} {...chromeText}>
              {shown.text}
            </Text>
          </Animated.View>
        </View>
      ) : null}
    </ToastContext.Provider>
  );
}

const styles = StyleSheet.create({
  layer: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'flex-end',
    paddingHorizontal: space.edge,
    paddingBottom: size.miniPlayer + space.l,
  },
  // The mock-up's toast strip: padding 10 × 14, radius 10, small type.
  toast: {
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.control,
  },
  text: { ...type.small },
});
