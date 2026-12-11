import { createElement, type ComponentType } from 'react';
import type { Scenario } from '../scenario';

// The harness's own scenarios: the static chrome, the font scale and countVisible are proved on them. Their screens live
// in chrome.tsx, which this file loads when a scenario is seeded (the spec imports this file in plain Node).
export const names = ['chrome-nav', 'chrome-tabs', 'chrome-rows', 'chrome-font-scale'] as const;

type Probes = typeof import('../chrome');
let probes: Probes | undefined;

function probe(pick: (p: Probes) => ComponentType): Pick<Scenario, 'Screen' | 'seed'> {
  return {
    Screen: () => createElement(pick(probes!)),
    seed: async () => {
      probes = await import('../chrome');
      return {};
    },
  };
}

export const scenarios: Record<(typeof names)[number], Scenario> = {
  'chrome-nav': { ...probe((p) => p.TitleProbe), nav: { title: 'Fallback title', back: true } },
  'chrome-tabs': { ...probe((p) => p.PlainProbe), nav: { title: 'Settings' }, tabBar: 'settings' },
  'chrome-rows': { ...probe((p) => p.RowsProbe), nav: { title: 'Rows' }, tabBar: 'recordings' },
  'chrome-font-scale': { ...probe((p) => p.FontScaleProbe), fontScale13: true },
};
