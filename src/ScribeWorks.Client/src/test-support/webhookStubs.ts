import { stubContract, type StubRoute } from './stubContract';

// The recording and webhook ids the golden files are written about.
const WEBHOOK = 'wh_7Hc2Lq';
const OTHER_WEBHOOK = 'wh_n8Q4tz';
const DELIVERY = 'msg_2Q9xV7kRZ4mN8pT1';
const RECORDING = '0193c7a1-5d3e-7b21-9c44-6a1e0f2b8d10';
const NOTICE = '0193c7b4-6a90-7d12-8e55-2c3f4a5b6d70';

declare global {
  interface Window {
    // Each request a story made, as "METHOD path", for its spec to read.
    calls?: string[];
  }
}

// A stubContract route for every H3-H5 route, answered by the golden files. Overrides replace a route or add one.
export function webhookRoutes(
  overrides: Record<string, StubRoute> = {},
): Record<string, StubRoute> {
  const hook = `/api/webhooks/${WEBHOOK}`;
  const other = `/api/webhooks/${OTHER_WEBHOOK}`;
  return {
    'GET /api/webhooks': 'webhooks/webhooks-page.json',
    'GET /api/server-webhooks': 'webhooks/server-webhooks-page.json',
    'GET /api/webhooks/new?scope=user': 'webhooks/webhook-edit-new.json',
    'GET /api/webhooks/new?scope=server': 'webhooks/webhook-edit-new.json',
    'GET /api/webhooks/summary': 'webhooks/summary.json',
    'GET /api/webhooks/notices': 'webhooks/notices.json',
    [`POST /api/webhooks/notices/${NOTICE}/seen`]: { status: 204 },
    'POST /api/webhooks': { status: 201, file: 'webhooks/webhook-secret.json' },
    [`GET ${hook}`]: 'webhooks/webhook-edit.json',
    [`PATCH ${hook}`]: 'webhooks/webhook-edit.json',
    [`DELETE ${hook}`]: { status: 204 },
    [`POST ${hook}/secret`]: 'webhooks/webhook-secret.json',
    [`POST ${hook}/turn-on`]: { status: 204 },
    [`POST ${hook}/test`]: 'webhooks/test-result.json',
    [`POST ${hook}/retry-now`]: { status: 204 },
    [`GET ${hook}/deliveries`]: 'webhooks/deliveries-page.json',
    [`GET ${other}/deliveries`]: 'webhooks/deliveries-page.json',
    [`GET ${hook}/deliveries/${DELIVERY}`]: 'webhooks/delivery-detail.json',
    [`POST ${hook}/deliveries/${DELIVERY}/redeliver`]: 'webhooks/delivery-detail.json',
    [`PUT /api/recordings/${RECORDING}/webhooks`]: 'webhooks/recording-webhooks.json',
    ...overrides,
  };
}

const isWebhookPath = (path: string) =>
  /^\/api\/(server-)?webhooks(\/|$)/.test(path) ||
  /^\/api\/recordings\/[^/]+\/webhooks$/.test(path);

// Stubs only the webhook routes with their golden files and leaves every other request to the fetch that was there,
// so a story that already routes its other requests (page.route in a spec) keeps doing so.
export function stubWebhooks(overrides: Record<string, StubRoute> = {}): () => void {
  const before = globalThis.fetch;
  const restoreStub = stubContract(webhookRoutes(overrides));
  const stubbed = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    return isWebhookPath(new URL(href, 'http://stub.local').pathname)
      ? stubbed(input, init)
      : before(input, init);
  };
  return () => {
    restoreStub();
    globalThis.fetch = before;
  };
}

// Logs each request as "METHOD path" on window.calls. Call it after the stubs are in place.
export function logCalls(): string[] {
  const calls: string[] = [];
  window.calls = calls;
  const inner = globalThis.fetch;
  globalThis.fetch = (input, init) => {
    const href = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    const url = new URL(href, 'http://stub.local');
    calls.push(`${(init?.method ?? 'GET').toUpperCase()} ${url.pathname}${url.search}`);
    return inner(input, init);
  };
  return calls;
}
