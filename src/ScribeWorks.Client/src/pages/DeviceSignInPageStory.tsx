import { useState } from 'react';
import { stubContract } from '../test-support/stubContract';
import { Route, Routes, useLocation } from 'react-router-dom';
import { MeProvider, RequireSignIn } from '../SignInGate';
import { DeviceSignInPage } from './DeviceSignInPage';

const MINT_ERROR = 'That sign-in request has expired.';

// Mounts the confirm page for its component test, with the network stubbed by C4's golden files (the error body is
// the API's { error } shape, which has no golden file). Each request is logged on window.calls as "METHOD path".
export function DeviceSignInPageStory({
  mintFails = false,
  signOutFails = false,
  proxy = false,
}: {
  mintFails?: boolean;
  signOutFails?: boolean;
  proxy?: boolean;
}) {
  useState(() => {
    const calls: string[] = [];
    (window as unknown as { calls: string[] }).calls = calls;
    stubContract({
      'GET /api/me': 'identity/me.json',
      'GET /api/auth/options': proxy
        ? 'identity/auth-options-proxy.json'
        : 'identity/auth-options.json',
      'POST /api/auth/sign-out': { status: 204 },
      'POST /api/auth/device-sessions/codes': 'device-sign-in/code-response.json',
    });
    const stubbed = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${String(input)}`);
      if (signOutFails && String(input) === '/api/auth/sign-out') {
        return new Response(JSON.stringify({ error: 'down' }), { status: 500 });
      }
      if (mintFails && method === 'POST' && String(input).includes('device-sessions')) {
        return new Response(JSON.stringify({ error: MINT_ERROR }), { status: 400 });
      }
      return stubbed(input, init);
    };
  });
  return (
    <MeProvider>
      <Routes>
        <Route
          path="/device-sign-in"
          element={
            <RequireSignIn allowPending>
              <DeviceSignInPage />
            </RequireSignIn>
          }
        />
        <Route path="/sign-in" element={<SignInStandIn />} />
      </Routes>
    </MeProvider>
  );
}

// Stands in for the sign-in page so the test can see where the person is sent (and what they return to).
function SignInStandIn() {
  const location = useLocation();
  return <p data-testid="sign-in-stand-in">{location.pathname + location.search}</p>;
}
