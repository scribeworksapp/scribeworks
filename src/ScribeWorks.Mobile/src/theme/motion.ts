import { Easing, useReducedMotion } from 'react-native-reanimated';

// Milliseconds. Motion runs 150-250 ms with a standard ease-out (SCR-1133 design, Motion).
export const durations = { press: 100, release: 150, fast: 150, base: 200, slow: 250 } as const;

// Reanimated's Easing, not React Native's: withTiming on the UI thread takes only a worklet, and throws on a plain
// function.
export const easeOut = Easing.out(Easing.cubic);

// True when the phone's Reduce Motion is on; movement becomes a fade.
export function useReduceMotion(): boolean {
  return useReducedMotion();
}
