import { useState } from 'react';
import { ToastProvider } from '../../../components/Toast';
import { LiveStoryHost } from '../../../test-support/liveInStory';
import { stubContract, type StubRoute } from '../../../test-support/stubContract';
import { TranscriptionSection } from './TranscriptionSection';

const admin = '/api/admin/transcription';
const ids = {
  local: 'whisper-large-v3-turbo-int8',
  cloud: 'local/whisper-large-v3-turbo-int8',
  provider: '6f1d3c52-a8e4-4b0f-9a7d-2b6c1e5f4a30',
};

// Every K6 and K7 route, answered by the golden files. Pass overrides to replace a route or add one, for instance the
// small server's page: { [`GET ${admin}`]: 'transcription/admin-small-server.json' }.
export function transcriptionRoutes(
  overrides: Record<string, StubRoute> = {},
): Record<string, StubRoute> {
  const page = 'transcription/admin.json';
  return {
    'GET /api/settings/transcription': 'transcription/options.json',
    'PUT /api/settings/transcription/consent': 'transcription/options.json',
    [`GET ${admin}`]: page,
    [`PUT ${admin}/enabled`]: page,
    [`POST ${admin}/local/${ids.local}/download`]: { status: 202, file: page },
    [`DELETE ${admin}/local/${ids.local}`]: page,
    [`PUT ${admin}/offer`]: page,
    [`PUT ${admin}/default`]: page,
    [`PUT ${admin}/cloud-allowed`]: page,
    [`GET ${admin}/cloud/available`]: 'transcription/cloud-available.json',
    [`POST ${admin}/cloud`]: page,
    [`DELETE ${admin}/cloud`]: page,
    ...overrides,
  };
}

// Mounts Settings > Transcription with the network stubbed by the golden files. Each request is logged on window.calls
// as "METHOD path body". A fake live connection, already live, is on window.__live for pushLive.
export function TranscriptionSectionStory({ routes = {} }: { routes?: Record<string, StubRoute> }) {
  useState(() => {
    const calls: string[] = [];
    (window as unknown as { calls: string[] }).calls = calls;
    stubContract(transcriptionRoutes(routes));
    const stubbed = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      calls.push(`${init?.method ?? 'GET'} ${String(input)} ${String(init?.body ?? '')}`.trim());
      return stubbed(input, init);
    };
  });
  return (
    <LiveStoryHost>
      <ToastProvider>
        <TranscriptionSection />
      </ToastProvider>
    </LiveStoryHost>
  );
}
