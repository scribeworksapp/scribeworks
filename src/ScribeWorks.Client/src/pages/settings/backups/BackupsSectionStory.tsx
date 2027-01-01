import { useState } from 'react';
import { stubContract, type StubRoute } from '../../../test-support/stubContract';
import { BackupsSection } from './BackupsSection';

const admin = '/api/admin/backups';

// Every K7 route, answered by the golden files. Pass overrides to replace a route or add one, for instance the page of
// a server that is not set up: { [`GET ${admin}`]: 'backups/page-not-set-up.json' }.
export function backupsRoutes(
  overrides: Record<string, StubRoute> = {},
): Record<string, StubRoute> {
  const page = 'backups/page.json';
  return {
    [`GET ${admin}`]: page,
    [`PUT ${admin}/settings`]: page,
    [`POST ${admin}/test`]: 'backups/test-ok.json',
    [`POST ${admin}/run`]: { status: 202, file: 'backups/page-running.json' },
    [`GET ${admin}/schedule-preview`]: 'backups/preview.json',
    ...overrides,
  };
}

// Mounts Settings > Backups with the network stubbed by the golden files. Each request is logged on window.calls as
// "METHOD path body".
export function BackupsSectionStory({ routes = {} }: { routes?: Record<string, StubRoute> }) {
  useState(() => {
    const calls: string[] = [];
    (window as unknown as { calls: string[] }).calls = calls;
    stubContract(backupsRoutes(routes));
    const stubbed = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      calls.push(`${init?.method ?? 'GET'} ${String(input)} ${String(init?.body ?? '')}`.trim());
      return stubbed(input, init);
    };
  });
  return <BackupsSection />;
}
