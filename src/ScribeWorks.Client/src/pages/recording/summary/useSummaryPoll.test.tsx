// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { stubContract } from '../../../test-support/stubContract';
import type { SummaryCard } from '../../../api/summaryTypes';
import { useSummaryPoll } from './useSummaryPoll';

const load = (name: string) =>
  JSON.parse(
    readFileSync(
      new URL(`../../../../../contracts/summaries/${name}.json`, import.meta.url),
      'utf8',
    ),
  ) as SummaryCard;
const ready = load('summary-card-ready');
const running = load('summary-card-running');

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Probe(props: { card: SummaryCard; onCard: (card: SummaryCard) => void }) {
  useSummaryPoll('rec-1', props.card, props.onCard);
  return null;
}

describe('useSummaryPoll', () => {
  let restore: () => void;
  let calls: number;
  beforeEach(() => {
    vi.useFakeTimers();
    calls = 0;
    restore = stubContract({
      'GET /api/recordings/rec-1/summary': 'summaries/summary-card-ready.json',
    });
    const stubbed = globalThis.fetch;
    globalThis.fetch = (...args) => {
      calls += 1;
      return stubbed(...args);
    };
  });
  afterEach(() => {
    restore();
    vi.useRealTimers();
  });

  async function render(card: SummaryCard, onCard: (card: SummaryCard) => void) {
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Probe, { card, onCard })));
    return root;
  }

  test('polls while running and stops when ready', async () => {
    const seen: SummaryCard[] = [];
    const root = await render(running, (card) => seen.push(card));

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2999);
    });
    expect(calls).toBe(0);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(calls).toBe(1);
    await act(async () => {
      await vi.waitFor(() => expect(seen).toHaveLength(1));
    });
    expect(seen[0].state).toBe('ready');

    // The page replaces the card with the ready one: nothing more is asked.
    await render(seen[0], (card) => seen.push(card));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(calls).toBe(1);
    root.unmount();
  });

  test('does not poll when pollAfterMs is null, and stops on unmount', async () => {
    const idle = await render(ready, () => undefined);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(calls).toBe(0);
    idle.unmount();

    const root = await render(running, () => undefined);
    root.unmount();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(30_000);
    });
    expect(calls).toBe(0);
  });
});
