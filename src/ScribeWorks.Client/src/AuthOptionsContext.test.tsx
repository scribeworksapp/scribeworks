import { act, StrictMode, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useAuthOptions, useAuthOptionsStatus } from './AuthOptionsContext';
import { MeProvider, useMe } from './SignInGate';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const SIGNED_IN = {
  signedIn: true,
  name: 'Sam Rivera',
  email: 'sam@example.com',
  photoUrl: null,
  state: 'approved',
  isAdmin: false,
};
const SIGNED_OUT = { ...SIGNED_IN, signedIn: false, name: null, email: null, state: null };
const OPTIONS = {
  google: false,
  signupMode: 'approval',
  allowedDomains: [],
  mode: 'proxy',
  proxy: { name: 'Acme sign-in', signOutUrl: null, refused: null },
};

function stubApi(me: unknown) {
  const fetchMock = vi.fn(
    async (path: string) => new Response(JSON.stringify(path === '/api/me' ? me : OPTIONS)),
  );
  vi.stubGlobal('fetch', fetchMock);
  return () => fetchMock.mock.calls.filter(([path]) => path === '/api/auth/options').length;
}

function Reader() {
  const options = useAuthOptions();
  const me = useMe();
  return (
    <span data-testid="read">
      {me === null ? 'loading' : me.signedIn ? 'in' : 'out'}:{options?.proxy?.name ?? 'none'}
    </span>
  );
}

let root: Root | undefined;
async function render(node: ReactNode) {
  const host = document.createElement('div');
  root = createRoot(host);
  await act(async () => root!.render(node));
  return host;
}

describe('AuthOptionsContext', () => {
  afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    vi.unstubAllGlobals();
  });

  it('loads options once and serves them signed in and signed out', async () => {
    for (const [me, who] of [
      [SIGNED_IN, 'in'],
      [SIGNED_OUT, 'out'],
    ] as const) {
      const reads = stubApi(me);

      const host = await render(
        <StrictMode>
          <MeProvider>
            <Reader />
          </MeProvider>
        </StrictMode>,
      );

      expect(host.textContent).toBe(`${who}:Acme sign-in`);
      expect(reads()).toBe(1);
      await act(async () => root?.unmount());
      vi.unstubAllGlobals();
    }
  });

  it('reports failed, not loading, when the options call fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (path: string) =>
        path === '/api/me'
          ? new Response(JSON.stringify(SIGNED_OUT))
          : Promise.reject(new Error('x')),
      ),
    );
    function Status() {
      return <span data-testid="status">{useAuthOptionsStatus()}</span>;
    }

    const host = await render(
      <MeProvider>
        <Status />
      </MeProvider>,
    );

    expect(host.textContent).toBe('failed');
  });
});
