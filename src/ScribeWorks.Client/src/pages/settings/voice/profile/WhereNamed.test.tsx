// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { VoiceProfilePage } from '../../../../api/voiceProfileTypes';
import { sharedEveryone, sharedOwn } from '../../../../test-support/sharedVoiceFixtures';
import type { SharedConsentDialogProps } from '../SharedConsentDialog';
import { WhereNamed } from './WhereNamed';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// Task 1f fills SharedConsentDialog; here it only has to be mounted with the right props.
const mounted: SharedConsentDialogProps[] = [];
vi.mock('../SharedConsentDialog', () => ({
  SharedConsentDialog: (props: SharedConsentDialogProps) => {
    mounted.push(props);
    return createElement('div', { 'data-testid': 'shared-consent-dialog' });
  },
}));

const page = (shared: VoiceProfilePage['shared']) =>
  ({ state: 'ready', shared }) as VoiceProfilePage;

describe('WhereNamed with the consent dialog', () => {
  let root: Root;
  let host: HTMLElement;
  let fetchMock: ReturnType<typeof vi.fn>;
  const pages: VoiceProfilePage[] = [];

  beforeEach(() => {
    mounted.length = 0;
    pages.length = 0;
    fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    host = document.createElement('div');
    document.body.append(host);
    root = createRoot(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    vi.unstubAllGlobals();
  });

  const render = (shared: VoiceProfilePage['shared']) =>
    act(() =>
      root.render(
        createElement(
          MemoryRouter,
          null,
          createElement(WhereNamed, { page: page(shared), onPage: (next) => pages.push(next) }),
        ),
      ),
    );
  const radio = (value: string) =>
    host.querySelector<HTMLInputElement>(`input[type="radio"][value="${value}"]`)!;

  test('Pick_WhenEveryonesRecordings_ShouldMountTheDialogWithTheSharedViewAndSendNothing', () => {
    render(sharedOwn);
    expect(host.querySelector('[data-testid="shared-consent-dialog"]')).toBeNull();

    act(() => radio('everyone').click());

    expect(host.querySelector('[data-testid="shared-consent-dialog"]')).not.toBeNull();
    expect(mounted.at(-1)?.shared).toBe(sharedOwn);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(radio('own').checked).toBe(true);
    expect(radio('everyone').checked).toBe(false);
  });

  test('Dialog_WhenSigned_ShouldCloseAndHandOnThePage', () => {
    render(sharedOwn);
    act(() => radio('everyone').click());
    const signed = page(sharedEveryone);

    act(() => mounted.at(-1)?.onSigned(signed));

    expect(pages).toEqual([signed]);
    expect(host.querySelector('[data-testid="shared-consent-dialog"]')).toBeNull();
  });

  test('Dialog_WhenClosed_ShouldLeaveTheChoiceAsItWas', () => {
    render(sharedOwn);
    act(() => radio('everyone').click());

    act(() => mounted.at(-1)?.onClose());

    expect(host.querySelector('[data-testid="shared-consent-dialog"]')).toBeNull();
    expect(radio('own').checked).toBe(true);
    expect(pages).toHaveLength(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
