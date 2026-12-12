import { createElement } from 'react';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

// Scenarios for the kit's own self-test (kit.spec.ts): one box whose height follows ?live=<n>, one that never changes.
// Plain DOM, not react-native: screens.spec.ts imports the scenario table in Node, where the app's modules can't load.
const box = (height: number) =>
  createElement('div', {
    'data-testid': 'kit-box',
    style: { height, width: 100, margin: 8, background: '#888' },
  });

export const scenarios: Record<string, Scenario> = {
  'stab-kit-growing': { Screen: () => box(20 + Number(harness.live ?? 0)) },
  'stab-kit-fixed': { Screen: () => box(40) },
};
