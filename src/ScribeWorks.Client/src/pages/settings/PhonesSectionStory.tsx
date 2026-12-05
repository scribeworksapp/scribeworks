import { useState } from 'react';
import type { DeviceRow } from '../../api/deviceSessionsTypes';
import { LiveStoryHost } from '../../test-support/liveInStory';
import { stubContract } from '../../test-support/stubContract';
import { PhonesSection } from './PhonesSection';

declare global {
  interface Window {
    // Each request as "METHOD path".
    calls: string[];
    // Phones that signed in after the golden list, added to each later GET of the list.
    newPhones: DeviceRow[];
  }
}

const LIST = '/api/auth/device-sessions';

// Mounts the Phones section for its component test, with a live connection and the network stubbed by C4's golden
// files. Each request is logged on window.calls; a phone the test pushes on window.newPhones joins the list.
export function PhonesSectionStory() {
  useState(() => {
    window.calls = [];
    window.newPhones = [];
    stubContract({
      'GET /api/me': 'identity/me.json',
      [`GET ${LIST}`]: 'device-sign-in/device-sessions.json',
      [`DELETE ${LIST}/a2c4e6f8-0b1d-4a3c-8e5f-7d9b1c3e5a70`]: { status: 204 },
    });
    const stubbed = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const method = init?.method ?? 'GET';
      window.calls.push(`${method} ${String(input)}`);
      const response = await stubbed(input, init);
      if (method !== 'GET' || String(input) !== LIST || window.newPhones.length === 0)
        return response;
      const view = (await response.json()) as { devices: DeviceRow[] };
      return Response.json({ devices: [...view.devices, ...window.newPhones] });
    };
  });
  return (
    <LiveStoryHost>
      <PhonesSection />
    </LiveStoryHost>
  );
}
