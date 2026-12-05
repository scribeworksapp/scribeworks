import { useState } from 'react';
import type { DeliveriesPage } from '../../api/webhooksTypes';
import type { StubRoute } from '../../test-support/stubContract';
import { logCalls, stubWebhooks } from '../../test-support/webhookStubs';
import { DeliveryLog } from './DeliveryLog';

const WEBHOOK = 'wh_n8Q4tz';
const LOG = `/api/webhooks/${WEBHOOK}/deliveries`;

type Props = {
  recordingId?: string | null;
  // Routes to change or add on top of the golden files.
  routes?: Record<string, StubRoute>;
  // The first read of the log answers 500; later reads answer with the golden file.
  failFirstLoad?: boolean;
  // Every Redeliver answers 500.
  failRedeliver?: boolean;
  // The log answers with a turned-off banner that offers Turn on, until Turn on is posted.
  turnedOff?: boolean;
  // Turn on answers 500.
  failTurnOn?: boolean;
};

// Mounts the delivery log for its component test, with the network answered by the golden files. Requests are logged
// on window.calls. A read "after" a row answers a second page of one row, built from the golden page.
export function DeliveryLogStory({
  recordingId = null,
  routes,
  failFirstLoad,
  failRedeliver,
  turnedOff,
  failTurnOn,
}: Props) {
  useState(() => {
    stubWebhooks({
      [`POST /api/webhooks/${WEBHOOK}/retry-now`]: { status: 204 },
      [`POST ${LOG}/msg_3Zq7Lm0Wp5Rs8Xa2/redeliver`]: 'webhooks/delivery-detail.json',
      [`POST /api/webhooks/${WEBHOOK}/turn-on`]: { status: 204 },
      ...routes,
    });
    const inner = globalThis.fetch;
    let failed = false;
    let turnedOn = false;
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input), 'http://stub.local');
      if (url.pathname === LOG && !failed && failFirstLoad) {
        failed = true;
        return Response.json({ error: 'Boom' }, { status: 500 });
      }
      if (failRedeliver && init?.method === 'POST' && url.pathname.endsWith('/redeliver'))
        return Response.json({ error: 'Boom' }, { status: 500 });
      if (url.pathname.endsWith('/turn-on') && init?.method === 'POST') {
        if (failTurnOn) return Response.json({ error: 'Boom' }, { status: 500 });
        turnedOn = true;
      }
      if (turnedOff && !turnedOn && url.pathname === LOG && !url.searchParams.has('after')) {
        const golden = (await (await inner(input, init)).json()) as DeliveriesPage;
        return Response.json({
          ...golden,
          banner: {
            title: 'Legal hold export was turned off',
            text: '10 deliveries in a row failed (connection timed out), so it stopped on 2 Jan 2026, 03:00:00 UTC. Events since then were not kept for it.',
            canRetryNow: false,
            canTurnOn: true,
          },
        });
      }
      if (url.pathname === LOG && url.searchParams.has('after')) {
        url.searchParams.delete('after');
        const first = (await (
          await inner(`${url.pathname}${url.search}`, init)
        ).json()) as DeliveriesPage;
        const second: DeliveriesPage = {
          ...first,
          rows: [{ ...first.rows[0], id: 'msg_page2', recordingTitle: 'Second page recording' }],
          shownLabel: 'Showing 7 of 48',
          next: null,
        };
        return Response.json(second);
      }
      return inner(input, init);
    };
    logCalls();
  });
  return <DeliveryLog webhookId={WEBHOOK} recordingId={recordingId} />;
}
