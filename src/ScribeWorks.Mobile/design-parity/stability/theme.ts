import { createElement, lazy, Suspense } from 'react';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

// Stability scenarios of the theme's LiveText. Names start `stab-theme-`. The app is imported when the scenario renders:
// screens.spec.ts loads this file in plain Node, where react-native can't load.
const widest = '999.9 MB of 999.9 MB';

// A line of text with a neighbour after it in a row, as in a settings row or a pill beside a title.
const row = (live: boolean) =>
  lazy(async () => {
    const [{ View, Text }, { LiveText }] = await Promise.all([
      import('react-native'),
      import('../../src/theme/LiveText'),
    ]);
    const text = harness.live ?? '0 MB of 0 MB';
    const style = { fontSize: 14 };
    return {
      default: () =>
        createElement(
          View,
          { style: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 16 } },
          live
            ? createElement(LiveText, { testID: 'livetext-line', text, widest, style })
            : createElement(Text, { testID: 'livetext-line', style }, text),
          createElement(View, {
            testID: 'livetext-neighbour',
            style: { width: 40, height: 20, backgroundColor: '#888' },
          }),
        ),
    };
  });

const draw = (live: boolean) => {
  const Row = row(live);
  return () => createElement(Suspense, { fallback: null }, createElement(Row));
};

export const scenarios: Record<string, Scenario> = {
  'stab-theme-livetext': { Screen: draw(true) },
  // The same row with a plain Text: the sweep must catch it moving, so a green LiveText sweep means something.
  'stab-theme-plain': { Screen: draw(false) },
};
