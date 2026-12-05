import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubFetch } from './test-support/stubFetch';
import { MeProvider, useMe } from './SignInGate';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function Name() {
  return <span>{useMe()?.name ?? 'loading'}</span>;
}

async function render(node: ReactNode) {
  const host = document.createElement('div');
  await act(async () => createRoot(host).render(node));
  return host;
}

describe('me context', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('loads once', async () => {
    const fetchMock = stubFetch(200, { signedIn: true, name: 'Joel', state: 'approved' });

    const host = await render(
      <MeProvider>
        <Name />
        <Name />
      </MeProvider>,
    );

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0][0]).toBe('/api/me');
    expect(host.textContent).toBe('JoelJoel');
  });
});
