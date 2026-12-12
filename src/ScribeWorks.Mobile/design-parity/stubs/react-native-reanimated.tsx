// Static stand-ins: the browser shot draws every animation at its end state. Motion is proved by jest and on a device.
import { createElement, type ReactNode } from 'react';
import { Text, View } from 'react-native-web';

const Animated = {
  View,
  Text,
  ScrollView: View,
  createAnimatedComponent: <T,>(component: T) => component,
};
export default Animated;
export { Animated };

export const useSharedValue = <T,>(value: T) => ({ value });
export const useAnimatedStyle = (factory: () => object) => factory();
export const useReducedMotion = () => false;
export const withTiming = <T,>(value: T) => value;
export const withSpring = <T,>(value: T) => value;
export const withDelay = <T,>(_ms: number, value: T) => value;
export const withRepeat = <T,>(value: T) => value;
export const cancelAnimation = () => undefined;
export const runOnJS = <A extends unknown[], R>(fn: (...args: A) => R) => fn;
export const interpolate = (value: number) => value;
export const Easing = {
  linear: (t: number) => t,
  ease: (t: number) => t,
  inOut: () => (t: number) => t,
  out: () => (t: number) => t,
  in: () => (t: number) => t,
  bezier: () => (t: number) => t,
  cubic: (t: number) => t,
};

// Entering and exiting builders chain (`FadeIn.duration(150)`): every link returns the same builder.
const builder: Record<string, unknown> = {};
for (const method of ['duration', 'delay', 'easing', 'springify', 'damping', 'withInitialValues']) {
  builder[method] = () => builder;
}
export const FadeIn = builder;
export const FadeOut = builder;
export const FadeInDown = builder;
export const FadeInUp = builder;
export const SlideInDown = builder;
export const SlideOutDown = builder;
export const LinearTransition = builder;

export const createAnimatedComponent = Animated.createAnimatedComponent;

export function ReanimatedProvider({ children }: { children?: ReactNode }) {
  return createElement('div', null, children);
}
