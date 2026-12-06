import { act, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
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
    // A body reads once, so each path gets a Response of its own.
    const fetchMock = vi.fn(
      async (path: string) =>
        new Response(
          JSON.stringify(
            path === '/api/me' ? { signedIn: true, name: 'Joel', state: 'approved' } : {},
          ),
        ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const host = await render(
      <MeProvider>
        <Name />
        <Name />
      </MeProvider>,
    );

    // The gate now also loads the auth options (C9a), once, beside /api/me.
    expect(fetchMock.mock.calls.map(([path]) => path).sort()).toEqual([
      '/api/auth/options',
      '/api/me',
    ]);
    expect(host.textContent).toBe('JoelJoel');
  });
});
