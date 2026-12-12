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
import { Tappable } from './Tappable';
import { useHaptics } from './haptics';
import { durations } from './motion';
import { chromeText, fonts, radius, size, space, type } from './tokens';
import { useTheme } from './useTheme';

export type ToastAction = { label: string; onPress(): void };
export type ToastOptions = {
  tone?: 'info' | 'error';
  // A second, quieter line under the text.
  detail?: string;
  // A text button at the end of the toast. Pressing it runs onPress once and closes the toast.
  action?: ToastAction;
  durationMs?: number;
  // Distance from the bottom edge of the layer to the bottom of the toast. The default sits above the mini player; a
  // screen whose controls are down there passes the top of what the toast must not cover.
  bottom?: number;
};
export type Toaster = { show(text: string, options?: ToastOptions): void };

const visibleMs = 2500; // strips-light.png: "one shared toast above the player, 2.5 s"
const ToastContext = createContext<Toaster | null>(null);

export function useToast(): Toaster {
  const toaster = useContext(ToastContext);
  if (!toaster) throw new Error('useToast needs a ToastProvider (FeedbackRoot mounts one).');
  return toaster;
}

type Shown = {
  id: number;
  text: string;
  tone: 'info' | 'error';
  detail?: string;
  action?: ToastAction;
  bottom?: number;
};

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
      setShown({
        id: counter.current,
        text,
        tone,
        detail: options?.detail,
        action: options?.action,
        bottom: options?.bottom,
      });
      timer.current = setTimeout(() => setShown(null), options?.durationMs ?? visibleMs);
    },
    [clear, haptics],
  );
  const pressAction = useCallback(() => {
    const action = shown?.action;
    clear();
    setShown(null);
    action?.onPress();
  }, [clear, shown]);
  const toaster = useMemo(() => ({ show }), [show]);
  // With an action the layer lets touches through everywhere but on the toast, so the screen under it stays usable.
  return (
    <ToastContext.Provider value={toaster}>
      {children}
      {shown ? (
        <View
          pointerEvents={shown.action ? 'box-none' : 'none'}
          style={[styles.layer, shown.bottom !== undefined && { paddingBottom: shown.bottom }]}
        >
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
            <View style={styles.body}>
              <Text style={[styles.text, { color: colors.ground }]} {...chromeText}>
                {shown.text}
              </Text>
              {shown.detail ? (
                <Text
                  style={[styles.text, styles.detail, { color: colors.ground }]}
                  {...chromeText}
                >
                  {shown.detail}
                </Text>
              ) : null}
            </View>
            {shown.action ? (
              <Tappable
                accessibilityRole="button"
                accessibilityLabel={shown.action.label}
                onPress={pressAction}
                hitSlop={space.s}
                style={styles.action}
              >
                <Text style={[styles.actionText, { color: colors.signal }]} {...chromeText}>
                  {shown.action.label}
                </Text>
              </Tappable>
            ) : null}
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
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingVertical: 10,
    paddingHorizontal: 14,
    borderRadius: radius.control,
  },
  body: { flex: 1 },
  text: { ...type.small },
  detail: { opacity: 0.75 },
  action: { justifyContent: 'center' },
  actionText: { ...type.small, fontFamily: fonts.bold },
});
