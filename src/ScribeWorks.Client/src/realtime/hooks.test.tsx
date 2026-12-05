import { createFakeLiveConnection } from '@scribeworks/core/testing';
import type { LiveEvent } from '@scribeworks/core';
import { act, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useLiveEvent, useReReadOnLive } from './hooks';
import { LiveProvider } from './LiveProvider';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root | undefined;
async function render(node: ReactNode) {
  root = createRoot(document.createElement('div'));
  await act(async () => root!.render(node));
}

function ReReads({ reRead }: { reRead: () => void }) {
  useReReadOnLive(reRead);
  return null;
}

describe('live hooks', () => {
  afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
  });

  it('useReReadOnLive_WhenStateEntersLive_ShouldCallReReadEachTime', async () => {
    const fake = createFakeLiveConnection();
    const reRead = vi.fn();
    await render(
      <LiveProvider connection={fake}>
        <ReReads reRead={reRead} />
      </LiveProvider>,
    );
    expect(reRead).not.toHaveBeenCalled();

    await act(async () => fake.goLive());
    expect(reRead).toHaveBeenCalledTimes(1);
    await act(async () => fake.drop());
    expect(reRead).toHaveBeenCalledTimes(1);
    await act(async () => fake.goLive());

    expect(reRead).toHaveBeenCalledTimes(2);
  });

  it('useReReadOnLive_WhenMountedWhileLive_ShouldNotReRead', async () => {
    const fake = createFakeLiveConnection();
    fake.goLive();
    const reRead = vi.fn();

    await render(
      <LiveProvider connection={fake}>
        <ReReads reRead={reRead} />
      </LiveProvider>,
    );

    expect(reRead).not.toHaveBeenCalled();
  });

  it('useLiveEvent_WhenListenerChanges_ShouldCallTheLatest', async () => {
    const fake = createFakeLiveConnection();
    const seen: string[] = [];
    function Listens({ tag }: { tag: string }) {
      useLiveEvent((e: LiveEvent) => seen.push(`${tag}:${e.type}`));
      return null;
    }
    const tree = (tag: string) => (
      <LiveProvider connection={fake}>
        <Listens tag={tag} />
      </LiveProvider>
    );
    await render(tree('a'));
    await act(async () => root!.render(tree('b')));

    await act(async () => fake.deliver({ type: 'peopleChanged' }));

    expect(seen).toEqual(['b:peopleChanged']);
  });
});
