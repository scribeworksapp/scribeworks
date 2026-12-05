import { useState } from 'react';
import { stubContract } from '../test-support/stubContract';
import { MeProvider } from '../SignInGate';
import { DeviceSignInPage } from './DeviceSignInPage';

const MINT_ERROR = 'That sign-in request has expired.';

// Mounts the confirm page for its component test, with the network stubbed by C4's golden files (the error body is
// the API's { error } shape, which has no golden file). Each request is logged on window.calls as "METHOD path".
export function DeviceSignInPageStory({ mintFails = false }: { mintFails?: boolean }) {
  useState(() => {
    const calls: string[] = [];
    (window as unknown as { calls: string[] }).calls = calls;
    stubContract({
      'GET /api/me': 'identity/me.json',
      'POST /api/auth/device-sessions/codes': 'device-sign-in/code-response.json',
    });
    const stubbed = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${String(input)}`);
      if (mintFails && method === 'POST') {
        return new Response(JSON.stringify({ error: MINT_ERROR }), { status: 400 });
      }
      return stubbed(input, init);
    };
  });
  return (
    <MeProvider>
      <DeviceSignInPage />
    </MeProvider>
  );
}
