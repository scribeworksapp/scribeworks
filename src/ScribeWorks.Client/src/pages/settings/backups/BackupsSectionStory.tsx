import { useState } from 'react';
import type { BackupStatusView, BackupsView } from '../../../api/backupsTypes';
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

type Props = {
  routes?: Record<string, StubRoute>;
  // The answers to the page's reads, in order; the last one repeats.
  reads?: StubRoute[];
  // The number of the read (0 is the first) that gets no answer until the spec calls window.release().
  holdRead?: number;
  // Replaces parts of the status on every read, for the kinds that have no golden file.
  status?: Partial<BackupStatusView>;
};

// Mounts Settings > Backups with the network stubbed by the golden files. Each request is logged on window.calls as
// "METHOD path body".
export function BackupsSectionStory({ routes = {}, reads, holdRead, status }: Props) {
  useState(() => {
    const calls: string[] = [];
    const page = window as unknown as { calls: string[]; release: () => void };
    page.calls = calls;
    const stubs = backupsRoutes(routes);
    stubContract(stubs);
    const stubbed = globalThis.fetch;
    let read = 0;
    globalThis.fetch = (input, init) => {
      const method = init?.method ?? 'GET';
      calls.push(`${method} ${String(input)} ${String(init?.body ?? '')}`.trim());
      if (method !== 'GET' || String(input) !== admin) return stubbed(input, init);
      const number = read++;
      if (reads) stubs[`GET ${admin}`] = reads[Math.min(number, reads.length - 1)];
      let answer = stubbed(input, init);
      if (status)
        answer = answer.then(async (response) => {
          const body = (await response.json()) as BackupsView;
          return Response.json({ ...body, status: { ...body.status, ...status } });
        });
      if (number !== holdRead) return answer;
      return new Promise<Response>((resolve) => {
        page.release = () => void answer.then(resolve);
      });
    };
  });
  return <BackupsSection />;
}
