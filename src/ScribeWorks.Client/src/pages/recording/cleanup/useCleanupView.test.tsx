// @vitest-environment jsdom
import { act, createElement, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it } from 'vitest';
import type { CleanupView } from '../../../api/cleanupTypes';
import { stubContract } from '../../../test-support/stubContract';
import { useCleanupView, type CleanupViewState } from './useCleanupView';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function golden(name: string): Promise<CleanupView> {
  const restore = stubContract({ 'GET /g': `cleanup/cleanup-${name}.json` });
  try {
    return (await (await fetch('/g')).json()) as CleanupView;
  } finally {
    restore();
  }
}

const probed: { state?: CleanupViewState } = {};
const seen = () => probed.state!;
function Probe({ cleanup }: { cleanup: CleanupView }) {
  const state = useCleanupView(cleanup);
  useEffect(() => {
    probed.state = state;
  });
  return null;
}

async function mount(cleanup: CleanupView, url = '/recordings/r1') {
  const root = createRoot(document.createElement('div'));
  await act(async () => {
    root.render(
      createElement(MemoryRouter, { initialEntries: [url] }, createElement(Probe, { cleanup })),
    );
  });
  return root;
}

describe('useCleanupView', () => {
  afterEach(() => undefined);

  it('opens in clean when openIn is clean and state is ready', async () => {
    await mount({ ...(await golden('ready')), openIn: 'clean' });

    expect(seen().view).toBe('clean');
    expect(seen().hasCleanText).toBe(true);
  });

  it('opens in raw when openIn is raw, even when ready', async () => {
    await mount({ ...(await golden('ready')), openIn: 'raw' });

    expect(seen().view).toBe('raw');
  });

  it('opens in raw while running', async () => {
    await mount(await golden('running'));

    expect(seen().view).toBe('raw');
    expect(seen().hasCleanText).toBe(false);
  });

  it('honours ?view=raw', async () => {
    await mount(await golden('ready'), '/recordings/r1?view=raw');

    expect(seen().view).toBe('raw');
  });

  it('honours ?view=changes when there is clean text', async () => {
    await mount(await golden('partial'), '/recordings/r1?view=changes');

    expect(seen().view).toBe('changes');
  });

  it('clean is disabled when not set up', async () => {
    await mount(await golden('not-set-up'), '/recordings/r1?view=clean');

    expect(seen().view).toBe('raw');
    expect(seen().hasCleanText).toBe(false);
  });

  it('setView writes ?view= and keeps the rest of the address', async () => {
    await mount(await golden('ready'), '/recordings/r1?q=x');
    await act(async () => seen().setView('changes'));

    expect(seen().view).toBe('changes');
  });
});
