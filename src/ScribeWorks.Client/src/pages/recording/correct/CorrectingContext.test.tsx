// @vitest-environment jsdom
import { act, createElement, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CleanupViewName } from '../../../api/cleanupTypes';
import type { CorrectionResultView } from '../../../api/correctionsTypes';
import { CorrectingProvider, useCorrecting, type Correcting } from './CorrectingContext';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const probed: { state?: Correcting } = {};
const seen = () => probed.state!;
function Probe() {
  const state = useCorrecting();
  useEffect(() => {
    probed.state = state;
  });
  return null;
}

type Options = { canCorrect?: boolean; view?: CleanupViewName; replacePage?: () => void };
const roots: ReturnType<typeof createRoot>[] = [];

async function mount(options: Options = {}) {
  const root = createRoot(document.createElement('div'));
  roots.push(root);
  const render = async (next: Options) => {
    await act(async () => {
      root.render(
        createElement(CorrectingProvider, {
          canCorrect: next.canCorrect ?? true,
          waitLabel: null,
          view: next.view ?? 'clean',
          replacePage: next.replacePage ?? (() => undefined),
          children: createElement(Probe),
        }),
      );
    });
  };
  await render(options);
  return render;
}

const result = { correctionId: 'c1', page: {}, writeAs: null } as unknown as CorrectionResultView;

describe('CorrectingContext', () => {
  afterEach(async () => {
    for (const root of roots.splice(0)) await act(async () => root.unmount());
  });

  it('outside a provider nothing can be corrected', async () => {
    const root = createRoot(document.createElement('div'));
    roots.push(root);
    await act(async () => root.render(createElement(Probe)));
    expect(seen().canCorrect).toBe(false);
    expect(seen().editing).toBeNull();
  });

  it('starts from a selection and from a line, in the open tab', async () => {
    await mount({ view: 'raw' });
    await act(async () => seen().startFromSelection(3, 4, 9));
    expect(seen().editing).toEqual({ index: 3, view: 'raw', start: 4, end: 9 });
    await act(async () => seen().startFromLine(5));
    expect(seen().editing).toEqual({ index: 5, view: 'raw', start: 0, end: 0 });
    await act(async () => seen().cancel());
    expect(seen().editing).toBeNull();
  });

  it('does not start when the person cannot correct, or on the Changes tab', async () => {
    const render = await mount({ canCorrect: false });
    await act(async () => seen().startFromLine(1));
    expect(seen().editing).toBeNull();
    await render({ canCorrect: true, view: 'changes' });
    await act(async () => seen().startFromLine(1));
    expect(seen().editing).toBeNull();
  });

  it('changing the tab closes the editor', async () => {
    const render = await mount({ view: 'clean' });
    await act(async () => seen().startFromLine(2));
    expect(seen().editing?.view).toBe('clean');
    await render({ view: 'raw' });
    expect(seen().view).toBe('raw');
    expect(seen().editing).toBeNull();
  });

  it('Clean, Raw, Clean does not bring the closed editor back', async () => {
    const render = await mount({ view: 'clean' });
    await act(async () => seen().startFromSelection(4, 2, 6));
    await render({ view: 'raw' });
    expect(seen().editing).toBeNull();
    await render({ view: 'clean' });
    expect(seen().editing).toBeNull();
  });

  it('losing and regaining canCorrect does not bring the closed editor back', async () => {
    const render = await mount({ canCorrect: true });
    await act(async () => seen().startFromLine(1));
    await render({ canCorrect: false });
    await render({ canCorrect: true });
    expect(seen().editing).toBeNull();
  });

  it('emitSaved tells each listener until it stops, and leaves the open line open', async () => {
    await mount();
    const heard = vi.fn();
    let stop = () => {};
    await act(async () => {
      stop = seen().onSaved(heard);
      seen().startFromLine(2);
    });
    await act(async () => seen().emitSaved(result, { removed: false }));
    expect(heard).toHaveBeenCalledWith(result, { removed: false });
    expect(seen().editing).toEqual({ index: 2, view: 'clean', start: 0, end: 0 });
    stop();
    await act(async () => seen().emitSaved(result, { removed: false }));
    expect(heard).toHaveBeenCalledTimes(1);
  });

  it('a save that finishes while another line is open leaves that line open', async () => {
    await mount();
    await act(async () => seen().startFromLine(2));
    await act(async () => seen().cancel());
    await act(async () => seen().startFromLine(5));
    await act(async () => seen().emitSaved(result, { removed: false }));
    expect(seen().editing?.index).toBe(5);
  });

  it('replacePage hands the page to the page', async () => {
    const replacePage = vi.fn();
    await mount({ replacePage });
    const page = result.page;
    await act(async () => seen().replacePage(page));
    expect(replacePage).toHaveBeenCalledWith(page);
  });
});
