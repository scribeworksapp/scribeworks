import { createFakeLiveConnection, type FakeLiveConnection } from '@scribeworks/core/testing';
import { act, StrictMode, type ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MeProvider, useSignOut } from '../SignInGate';
import { useLiveState } from './hooks';
import { LiveHost } from './LiveHost';
import { LiveProvider } from './LiveProvider';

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

// GET /api/me answers `me`, and sign-out answers 204. Each call gets its own Response (a body reads once).
function stubApi(me: unknown) {
  const fetchMock = vi.fn(async (path: string) =>
    path === '/api/me' ? new Response(JSON.stringify(me)) : new Response(null, { status: 204 }),
  );
  vi.stubGlobal('fetch', fetchMock);
  return { meReads: () => fetchMock.mock.calls.filter(([path]) => path === '/api/me').length };
}

// Hands out a fresh fake per call and keeps them all.
function fakes() {
  const made: FakeLiveConnection[] = [];
  const connect = () => {
    const fake = createFakeLiveConnection();
    made.push(fake);
    return fake;
  };
  return { made, connect };
}

function State() {
  return <span data-testid="state">{useLiveState()}</span>;
}

let root: Root | undefined;
async function render(node: ReactNode) {
  const host = document.createElement('div');
  root = createRoot(host);
  await act(async () => root!.render(node));
  return host;
}

describe('LiveHost', () => {
  afterEach(async () => {
    await act(async () => root?.unmount());
    root = undefined;
    vi.unstubAllGlobals();
  });

  it('LiveHost_WhenSignedOut_ShouldNotStart', async () => {
    stubApi(SIGNED_OUT);
    const { made, connect } = fakes();

    const host = await render(
      <MeProvider>
        <LiveHost connect={connect}>
          <State />
        </LiveHost>
      </MeProvider>,
    );

    expect(made).toEqual([]);
    expect(host.textContent).toBe('offline');
  });

  it('LiveHost_WhenSignedIn_ShouldStartAndStopOnSignOut', async () => {
    stubApi(SIGNED_IN);
    const { made, connect } = fakes();
    function SignOut() {
      const signOut = useSignOut();
      return <button onClick={() => void signOut()}>Sign out</button>;
    }

    const host = await render(
      <MeProvider>
        <LiveHost connect={connect}>
          <State />
          <SignOut />
        </LiveHost>
      </MeProvider>,
    );
    expect(made).toHaveLength(1);
    expect(made[0].starts).toBe(1);
    await act(async () => made[0].goLive());
    expect(host.textContent).toBe('liveSign out');

    await act(async () => host.querySelector('button')!.click());

    expect(made).toHaveLength(1);
    expect(made[0].stops).toBe(1);
    expect(host.textContent).toBe('offlineSign out');
  });

  it('LiveHost_WhenRefused401_ShouldRefreshMe', async () => {
    const api = stubApi(SIGNED_IN);
    const { made, connect } = fakes();
    await render(
      <MeProvider>
        <LiveHost connect={connect}>
          <State />
        </LiveHost>
      </MeProvider>,
    );
    expect(api.meReads()).toBe(1);

    await act(async () => made[0].refuse(401));

    expect(api.meReads()).toBe(2);
  });

  it('LiveProvider_WhenAccountChanged_ShouldRefreshMe', async () => {
    const api = stubApi(SIGNED_IN);
    const fake = createFakeLiveConnection();
    await render(
      <MeProvider>
        <LiveProvider connection={fake}>
          <State />
        </LiveProvider>
      </MeProvider>,
    );

    await act(async () => fake.deliver({ type: 'devicesChanged' }));
    expect(api.meReads()).toBe(1);
    await act(async () => fake.deliver({ type: 'accountChanged' }));

    expect(api.meReads()).toBe(2);
  });

  it('LiveHost_WhenStrictModeRemounts_ShouldUseAFreshConnection', async () => {
    stubApi(SIGNED_IN);
    const { made, connect } = fakes();
    // Signed in before LiveHost mounts, so its first effect run is the one StrictMode runs twice.
    await render(<MeProvider>{null}</MeProvider>);
    await act(async () =>
      root!.render(
        <MeProvider>
          <StrictMode>
            <LiveHost connect={connect}>
              <State />
            </LiveHost>
          </StrictMode>
        </MeProvider>,
      ),
    );

    expect(made).toHaveLength(2);
    expect([made[0].starts, made[0].stops]).toEqual([1, 1]);
    expect([made[1].starts, made[1].stops]).toEqual([1, 0]);
  });
});
