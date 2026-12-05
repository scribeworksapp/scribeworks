import { afterEach, describe, expect, it, vi } from 'vitest';
import { stubFetch } from '../test-support/stubFetch';
import { recordingApi } from './recording';
import { webhooksApi } from './webhooks';
import type { WebhookInput } from './webhooksTypes';

const input: WebhookInput = {
  name: 'n8n',
  url: 'https://example.com/hook',
  scope: 'user',
  events: ['transcript.ready'],
  includeText: false,
  active: true,
};

type Case = {
  name: string;
  call: () => Promise<unknown>;
  path: string;
  method: string;
  body?: unknown;
};

const cases: Case[] = [
  { name: 'list', call: () => webhooksApi.list(), path: '/api/webhooks', method: 'GET' },
  {
    name: 'serverList',
    call: () => webhooksApi.serverList(),
    path: '/api/server-webhooks',
    method: 'GET',
  },
  {
    name: 'blank',
    call: () => webhooksApi.blank('server'),
    path: '/api/webhooks/new?scope=server',
    method: 'GET',
  },
  {
    name: 'get',
    call: () => webhooksApi.get('wh_a b'),
    path: '/api/webhooks/wh_a%20b',
    method: 'GET',
  },
  {
    name: 'create',
    call: () => webhooksApi.create(input),
    path: '/api/webhooks',
    method: 'POST',
    body: input,
  },
  {
    name: 'update',
    call: () => webhooksApi.update('wh_a', input),
    path: '/api/webhooks/wh_a',
    method: 'PATCH',
    body: input,
  },
  {
    name: 'remove',
    call: () => webhooksApi.remove('wh_a'),
    path: '/api/webhooks/wh_a',
    method: 'DELETE',
  },
  {
    name: 'rotate',
    call: () => webhooksApi.rotate('wh_a', true),
    path: '/api/webhooks/wh_a/secret',
    method: 'POST',
    body: { keepOld: true },
  },
  {
    name: 'turnOn',
    call: () => webhooksApi.turnOn('wh_a'),
    path: '/api/webhooks/wh_a/turn-on',
    method: 'POST',
  },
  {
    name: 'test',
    call: () => webhooksApi.test('wh_a', 'summary.ready'),
    path: '/api/webhooks/wh_a/test',
    method: 'POST',
    body: { event: 'summary.ready' },
  },
  {
    name: 'retryNow',
    call: () => webhooksApi.retryNow('wh_a'),
    path: '/api/webhooks/wh_a/retry-now',
    method: 'POST',
  },
  {
    name: 'deliveries',
    call: () => webhooksApi.deliveries('wh_a', { filter: 'failed', after: 'x/y' }),
    path: '/api/webhooks/wh_a/deliveries?filter=failed&after=x%2Fy',
    method: 'GET',
  },
  {
    name: 'delivery',
    call: () => webhooksApi.delivery('wh_a', 'msg_1 2'),
    path: '/api/webhooks/wh_a/deliveries/msg_1%202',
    method: 'GET',
  },
  {
    name: 'redeliver',
    call: () => webhooksApi.redeliver('wh_a', 'msg_1'),
    path: '/api/webhooks/wh_a/deliveries/msg_1/redeliver',
    method: 'POST',
  },
  {
    name: 'notices',
    call: () => webhooksApi.notices(),
    path: '/api/webhooks/notices',
    method: 'GET',
  },
  {
    name: 'seen',
    call: () => webhooksApi.seen('n 1'),
    path: '/api/webhooks/notices/n%201/seen',
    method: 'POST',
  },
];

describe('webhooksApi', () => {
  afterEach(() => vi.unstubAllGlobals());

  it.each(cases)('each function calls its route with its method and body: $name', async (c) => {
    const fetchMock = stubFetch(200, {});

    await c.call();

    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe(c.path);
    expect(init.method).toBe(c.method);
    if (c.body === undefined) expect(init.body).toBeUndefined();
    else expect(JSON.parse(init.body)).toEqual(c.body);
  });

  it('deliveries leaves out empty query values', async () => {
    const fetchMock = stubFetch(200, {});

    await webhooksApi.deliveries('wh_a', {
      filter: undefined,
      event: '',
      recording: 'rec 1',
      after: '',
    });

    expect(fetchMock.mock.calls[0][0]).toBe('/api/webhooks/wh_a/deliveries?recording=rec+1');
  });

  it('deliveries with no query values asks for the bare route', async () => {
    const fetchMock = stubFetch(200, {});

    await webhooksApi.deliveries('wh_a', {});

    expect(fetchMock.mock.calls[0][0]).toBe('/api/webhooks/wh_a/deliveries');
  });

  it('setSendToWebhooks puts the switch to the recording', async () => {
    const fetchMock = stubFetch(200, { sendToWebhooks: false, rows: [] });

    await recordingApi.setSendToWebhooks('rec 1', false);

    const [path, init] = fetchMock.mock.calls[0];
    expect(path).toBe('/api/recordings/rec%201/webhooks');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual({ send: false });
  });
});
