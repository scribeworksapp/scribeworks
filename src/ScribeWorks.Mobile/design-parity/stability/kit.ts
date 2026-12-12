import { createElement } from 'react';
import { View } from 'react-native';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

// Scenarios for the kit's own self-test (kit.spec.ts): one box whose height follows ?live=<n>, one that never changes.
const box = (height: number) =>
  createElement(View, {
    testID: 'kit-box',
    style: { height, width: 100, margin: 8, backgroundColor: '#888' },
  });

export const scenarios: Record<string, Scenario> = {
  'stab-kit-growing': { Screen: () => box(20 + Number(harness.live ?? 0)) },
  'stab-kit-fixed': { Screen: () => box(40) },
};
