import { createElement, type ReactNode } from 'react';
import { View } from 'react-native-web';

// A browser shot has no gestures: the root view is a plain View.
export const GestureHandlerRootView = View;

// GestureDetector draws its child, so a drag handle shows.
export const GestureDetector = ({ children }: { gesture?: unknown; children?: ReactNode }) =>
  createElement(View, null, children);

// Every gesture is a chain that does nothing.
const chain: Record<string, unknown> = new Proxy({}, { get: () => (): unknown => chain }) as Record<
  string,
  unknown
>;
export const Gesture = {
  Pan: () => chain,
  LongPress: () => chain,
  Simultaneous: () => chain,
};
