import { createElement } from 'react';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

// Stability scenarios of the theme's LiveText. Names start `stab-theme-`. The app is imported when the scenario is seeded:
// screens.spec.ts loads this file in plain Node, where react-native can't load. The seed finishes before the screen
// renders, so the row is drawn in the first render and data-ready never beats it.
const widest = '999.9 MB of 999.9 MB';

type Loaded = [typeof import('react-native'), typeof import('../../src/theme/LiveText')];
let loaded: Loaded | undefined;
const preload = async () => {
  loaded = await Promise.all([import('react-native'), import('../../src/theme/LiveText')]);
  return {};
};

// A line of text with a neighbour after it in a row, as in a settings row or a pill beside a title.
const row = (live: boolean) => () => {
  const [{ View, Text }, { LiveText }] = loaded!;
  const text = harness.live ?? '0 MB of 0 MB';
  const style = { fontSize: 14 };
  return createElement(
    View,
    { style: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 16 } },
    live
      ? createElement(LiveText, { testID: 'livetext-line', text, widest, style })
      : createElement(Text, { testID: 'livetext-line', style }, text),
    createElement(View, {
      testID: 'livetext-neighbour',
      style: { width: 40, height: 20, backgroundColor: '#888' },
    }),
  );
};

export const scenarios: Record<string, Scenario> = {
  'stab-theme-livetext': { Screen: row(true), seed: preload },
  // The same row with a plain Text: the sweep must catch it moving, so a green LiveText sweep means something.
  'stab-theme-plain': { Screen: row(false), seed: preload },
};
