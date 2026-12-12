import { createElement, useEffect, useState } from 'react';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

// Scenarios for the kit's own self-test (kit.spec.ts): one box whose height follows ?live=<n>, one that never changes.
// Plain DOM, not react-native: screens.spec.ts imports the scenario table in Node, where the app's modules can't load.
const box = (height: number) =>
  createElement('div', {
    'data-testid': 'kit-box',
    style: { height, width: 100, margin: 8, background: '#888' },
  });

// Draws the box only after delayMs; with every = ms the height then keeps changing (a screen that never settles).
function Late({
  delayMs,
  height,
  every,
}: {
  delayMs: number;
  height: () => number;
  every?: number;
}) {
  const [tick, setTick] = useState(-1);
  useEffect(() => {
    const start = setTimeout(() => {
      setTick(0);
      if (every) timer = setInterval(() => setTick((t) => t + 1), every);
    }, delayMs);
    let timer: ReturnType<typeof setInterval> | undefined;
    return () => {
      clearTimeout(start);
      if (timer) clearInterval(timer);
    };
  }, [delayMs, every]);
  return tick < 0 ? null : box(height() + (every ? tick * 3 : 0));
}

// Two 200 dp chips in a wrapping row; the second is 190 dp wide at live 0 and 210 dp at live 1. The row wraps below about
// 390 dp at live 0 and below about 410 dp at live 1: a wrap that flips only between those widths.
function Chips() {
  const second = 190 + 20 * Number(harness.live ?? 0);
  const chip = (width: number) =>
    createElement('div', { style: { width, height: 20, background: '#888' } });
  return createElement(
    'div',
    { 'data-testid': 'kit-box', style: { display: 'flex', flexWrap: 'wrap' } },
    chip(200),
    chip(second),
  );
}

// A watched box under a sibling whose height follows ?live=<n>: the box keeps its size and x, and is pushed down.
function Pushed() {
  return createElement(
    'div',
    null,
    createElement('div', {
      'data-testid': 'kit-above',
      style: { height: 10 + Number(harness.live ?? 0), width: 100, background: '#ccc' },
    }),
    box(40),
  );
}

export const scenarios: Record<string, Scenario> = {
  'stab-kit-growing': { Screen: () => box(20 + Number(harness.live ?? 0)) },
  'stab-kit-fixed': { Screen: () => box(40) },
  // Drawn about 800 ms after mounting, at the same height every time.
  'stab-kit-late': { Screen: () => createElement(Late, { delayMs: 800, height: () => 40 }) },
  // Drawn about 800 ms after mounting, at a height that follows ?live=<n>.
  'stab-kit-late-growing': {
    Screen: () =>
      createElement(Late, { delayMs: 800, height: () => 20 + Number(harness.live ?? 0) }),
  },
  'stab-kit-wraps-near-400': { Screen: () => createElement(Chips) },
  'stab-kit-pushed': { Screen: () => createElement(Pushed) },
  // Drawn at once, never stops changing height.
  'stab-kit-restless': {
    Screen: () => createElement(Late, { delayMs: 0, height: () => 40, every: 40 }),
  },
};
