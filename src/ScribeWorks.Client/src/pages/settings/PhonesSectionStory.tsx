import { useState } from 'react';
import { stubContract } from '../../test-support/stubContract';
import { PhonesSection } from './PhonesSection';

// Mounts the Phones section for its component test, with the network stubbed by C4's golden files. Each request is
// logged on window.calls as "METHOD path".
export function PhonesSectionStory() {
  useState(() => {
    const calls: string[] = [];
    (window as unknown as { calls: string[] }).calls = calls;
    stubContract({
      'GET /api/me': 'identity/me.json',
      'GET /api/auth/device-sessions': 'device-sign-in/device-sessions.json',
      'DELETE /api/auth/device-sessions/a2c4e6f8-0b1d-4a3c-8e5f-7d9b1c3e5a70': { status: 204 },
    });
    const stubbed = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      calls.push(`${init?.method ?? 'GET'} ${String(input)}`);
      return stubbed(input, init);
    };
  });
  return <PhonesSection />;
}
