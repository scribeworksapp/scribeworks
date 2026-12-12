// reanimated's own mock (react-native-reanimated/mock) starts the real library, whose JS module throws under jest
// unless jest.config.js uses reanimated's resolver, so this is a small fake: animations finish at once and style
// hooks return the style as it is. Reduce Motion is off; a spec turns it on with jest.mocked(useReducedMotion).
// jest.setup.ts mocks react-native-reanimated with it, and jest.config.js maps react-native-reanimated/mock to it,
// so expo-router/testing-library (which re-mocks reanimated with that path) lands on the same fake.
import * as RN from 'react-native';

function reanimatedFake() {
  const layoutAnimation = (): Record<string, unknown> => {
    const animation: Record<string, unknown> = {};
    for (const method of ['duration', 'delay', 'easing', 'springify', 'damping', 'withCallback'])
      animation[method] = () => animation;
    return animation;
  };
  const Animated = {
    View: RN.View,
    Text: RN.Text,
    Image: RN.Image,
    ScrollView: RN.ScrollView,
    FlatList: RN.FlatList,
    createAnimatedComponent: <T>(component: T) => component,
  };
  const finish = (value: unknown, _config?: unknown, callback?: (finished: boolean) => void) => {
    callback?.(true);
    return value;
  };
  return {
    __esModule: true,
    default: Animated,
    ...Animated,
    useSharedValue: <T>(initial: T) => ({ value: initial }),
    useDerivedValue: (compute: () => unknown) => ({ value: compute() }),
    useAnimatedStyle: (compute: () => unknown) => compute(),
    useAnimatedProps: (compute: () => unknown) => compute(),
    useAnimatedReaction: jest.fn(),
    useReducedMotion: jest.fn(() => false),
    withTiming: finish,
    withSpring: finish,
    withDelay: (_delay: number, value: unknown) => value,
    withSequence: (...values: unknown[]) => values[values.length - 1],
    withRepeat: (value: unknown) => value,
    cancelAnimation: jest.fn(),
    runOnJS: <T>(fn: T) => fn,
    runOnUI: <T>(fn: T) => fn,
    // Gesture handler hooks its callbacks to reanimated through useEvent; nothing is delivered under jest.
    useEvent: () => () => undefined,
    interpolate: (x: number, input: number[], output: number[]) => {
      const above = input.findIndex((v) => x <= v);
      const i =
        above === -1 ? input.length - 2 : Math.max(0, Math.min(input.length - 2, above - 1));
      const t = (x - input[i]) / (input[i + 1] - input[i]);
      return output[i] + (output[i + 1] - output[i]) * Math.max(0, Math.min(1, t));
    },
    // React Native's Easing has the same shape as reanimated's and needs no worklet runtime under jest.
    Easing: RN.Easing,
    Extrapolation: { CLAMP: 'clamp', EXTEND: 'extend', IDENTITY: 'identity' },
    FadeIn: layoutAnimation(),
    FadeOut: layoutAnimation(),
    FadeInDown: layoutAnimation(),
    FadeInUp: layoutAnimation(),
    LinearTransition: layoutAnimation(),
  };
}

module.exports = reanimatedFake();
