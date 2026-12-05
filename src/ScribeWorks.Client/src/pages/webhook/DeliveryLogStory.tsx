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
};

// Mounts the delivery log for its component test, with the network answered by the golden files. Requests are logged
// on window.calls. A read "after" a row answers a second page of one row, built from the golden page.
export function DeliveryLogStory({
  recordingId = null,
  routes,
  failFirstLoad,
  failRedeliver,
}: Props) {
  useState(() => {
    stubWebhooks({
      [`POST /api/webhooks/${WEBHOOK}/retry-now`]: { status: 204 },
      [`POST ${LOG}/msg_3Zq7Lm0Wp5Rs8Xa2/redeliver`]: 'webhooks/delivery-detail.json',
      ...routes,
    });
    const inner = globalThis.fetch;
    let failed = false;
    globalThis.fetch = async (input, init) => {
      const url = new URL(String(input), 'http://stub.local');
      if (url.pathname === LOG && !failed && failFirstLoad) {
        failed = true;
        return Response.json({ error: 'Boom' }, { status: 500 });
      }
      if (failRedeliver && init?.method === 'POST' && url.pathname.endsWith('/redeliver'))
        return Response.json({ error: 'Boom' }, { status: 500 });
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
