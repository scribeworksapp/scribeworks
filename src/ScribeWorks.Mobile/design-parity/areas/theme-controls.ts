// screens.spec.ts imports the area files in plain Node, so the matrix component (react-native, the app's theme) loads
// lazily, in its own file.
import { createElement, lazy, Suspense } from 'react';
import type { Scenario } from '../scenario';

export const names = ['interaction-matrix'] as const;

const Matrix = lazy(() => import('./themeControlsMatrix'));

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'interaction-matrix': {
    Screen: () => createElement(Suspense, { fallback: null }, createElement(Matrix)),
    // Waits for the lazy matrix to mount before the harness marks the screen ready.
    after: async () => {
      await import('./themeControlsMatrix');
      await new Promise((resolve) => setTimeout(resolve, 300));
    },
  },
};
