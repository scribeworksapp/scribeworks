import { describe, expect, it } from 'vitest';
import type {
  DeliveriesPage,
  DeliveryDetail,
  Notices,
  RecordingWebhooks,
  RotateSecretRequest,
  SendToWebhooksRequest,
  ServerWebhooksPage,
  TestRequest,
  TestResult,
  WebhookEdit,
  WebhookInput,
  WebhookSecret,
  WebhooksPage,
  WebhooksSummary,
} from './webhooksTypes';

// Golden files load the way stubContract loads them, so the Docker build needs no src/contracts.
const contracts = import.meta.glob('../../../contracts/webhooks/*.json', { import: 'default' });

const status = { kind: 'active', label: 'Active' };
const head = { id: 'wh_7Hc2Lq', name: 'n', isServer: false, status, deliveriesCount: 1 };
const row = {
  id: 'wh_7Hc2Lq',
  name: 'n',
  urlLabel: 'example.com/hook',
  eventsLabel: 'transcript.ready',
  events: ['transcript.ready'],
  status,
  lastDeliveryLabel: '200 · 5 Dec 2026, 10:41:07 UTC',
};
const edit: WebhookEdit = {
  id: 'wh_7Hc2Lq',
  name: 'n',
  url: 'https://example.com/hook',
  scope: 'user',
  canChooseScope: false,
  events: [
    {
      type: 'cleanup.ready',
      description: 'd',
      selected: false,
      available: false,
      offLabel: 'Not on this server yet',
      offHint: 'h',
    },
  ],
  includeText: false,
  active: true,
  status,
  secretHint: 'whsec_••••3kPq',
  oldSecretStopsLabel: 'Old secret stops working 6 Dec 2026, 10:41:07 UTC',
  deliveriesCount: 1,
  samples: [{ type: 'transcript.ready', withLinks: '{}', withText: '{}' }],
};
const detail: DeliveryDetail = {
  id: 'msg_2Q9xV7kRZ4mN8pT1',
  webhook: head,
  event: 'transcript.ready',
  recordingTitle: 't',
  recordingUrl: 'https://scribe.example.com/recordings/1',
  ownerName: 'o',
  raisedLabel: 'l',
  triesLabel: '1',
  status,
  method: 'POST',
  url: 'https://example.com/hook',
  requestHeaders: [{ name: 'content-type', value: 'application/json', highlight: false }],
  body: '{}',
  tries: [
    {
      number: 1,
      timeLabel: 'l',
      httpLabel: '200',
      durationLabel: '1 ms',
      note: 'OK. Done.',
      responseHeaders: 'a: b',
      responseBody: '{}',
    },
  ],
  canRedeliver: true,
};

// A hand-written example of each type, and the golden files that must have its shape.
const webhooksPage: WebhooksPage = {
  serverName: 's',
  rows: [row],
  serverWebhooks: [{ name: 'n', host: 'h', eventsLabel: 'e', contentLabel: 'c', addedBy: 'a' }],
};
const serverWebhooksPage: ServerWebhooksPage = {
  peopleLabel: '6 people',
  rows: [{ ...row, contentLabel: 'IDs and a link' }],
  turnedOff: [{ webhookId: 'wh_7Hc2Lq', title: 't', text: 'x' }],
};
const input: WebhookInput = {
  name: 'n',
  url: 'https://example.com/hook',
  scope: 'user',
  events: ['transcript.ready'],
  includeText: false,
  active: true,
};
const secret: WebhookSecret = { id: 'wh_7Hc2Lq', secret: 'whsec_x' };
const rotate: RotateSecretRequest = { keepOld: true };
const testRequest: TestRequest = { event: 'transcript.ready' };
const testResult: TestResult = {
  delivered: true,
  statusLabel: 's',
  hint: 'h',
  deliveryId: 'msg_6Rj2Ks9Vd4Pw1Ne7',
};
const summary: WebhooksSummary = {
  mineOn: 1,
  mineFailing: 0,
  serverCount: 1,
  settingsUrl: 'https://scribe.example.com/settings/webhooks',
};
const deliveriesPage: DeliveriesPage = {
  webhook: head,
  banner: { title: 't', text: 'x', canRetryNow: true, canTurnOn: false },
  counts: { all: 1, failed: 0, retrying: 0, skipped: 0 },
  events: ['transcript.ready'],
  retentionLabel: 'Deliveries are kept for 30 days',
  rows: [
    {
      id: 'msg_5Fk8Rt2Yw9Lq3Xz1',
      timeLabel: 'l',
      event: 'transcript.ready',
      recordingTitle: 't',
      httpLabel: '200',
      durationLabel: '1 ms',
      triesLabel: '1',
      status,
      canRedeliver: true,
    },
  ],
  shownLabel: 'Showing 1 of 1',
  next: 'msg_5Fk8Rt2Yw9Lq3Xz1',
};
const recordingWebhooks: RecordingWebhooks = {
  sendToWebhooks: true,
  rows: [
    {
      webhookId: 'wh_7Hc2Lq',
      name: 'n',
      isServer: false,
      lastLabel: 'Skipped',
      deliveriesUrl: '/settings/webhooks/wh_7Hc2Lq/deliveries',
    },
  ],
};
const sendRequest: SendToWebhooksRequest = { send: false };
const notices: Notices = {
  notices: [
    { id: '0193', title: 't', text: 'x', logUrl: '/settings/webhooks/wh_7Hc2Lq/deliveries' },
  ],
};

const cases: [type: string, example: unknown, goldens: string[]][] = [
  ['WebhooksPage', webhooksPage, ['webhooks-page', 'webhooks-page-empty']],
  ['ServerWebhooksPage', serverWebhooksPage, ['server-webhooks-page']],
  ['WebhookEdit', edit, ['webhook-edit', 'webhook-edit-new']],
  ['WebhookInput', input, ['webhook-input']],
  ['WebhookSecret', secret, ['webhook-secret']],
  ['RotateSecretRequest', rotate, ['rotate-request']],
  ['TestRequest', testRequest, ['test-request']],
  ['TestResult', testResult, ['test-result', 'test-result-failed']],
  ['WebhooksSummary', summary, ['summary']],
  ['DeliveriesPage', deliveriesPage, ['deliveries-page', 'deliveries-page-empty']],
  ['DeliveryDetail', detail, ['delivery-detail', 'delivery-detail-skipped']],
  ['RecordingWebhooks', recordingWebhooks, ['recording-webhooks']],
  ['SendToWebhooksRequest', sendRequest, ['send-request']],
  ['Notices', notices, ['notices', 'notices-empty']],
];

function kind(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

// What differs between the two values: a key on one side only, or a different kind of value. A null on either side is
// a nullable field and is not compared further, and arrays are compared by their first items.
function differences(path: string, a: unknown, b: unknown): string[] {
  const [ka, kb] = [kind(a), kind(b)];
  if (ka === 'null' || kb === 'null') return [];
  if (ka !== kb) return [`${path}: ${ka} against ${kb}`];
  if (ka === 'array') {
    const [x, y] = [a as unknown[], b as unknown[]];
    return x.length > 0 && y.length > 0 ? differences(`${path}[0]`, x[0], y[0]) : [];
  }
  if (ka !== 'object') return [];
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>];
  const keys = new Set([...Object.keys(x), ...Object.keys(y)]);
  return [...keys].flatMap((key) => {
    if (!(key in x)) return [`${path}.${key}: only in the golden file`];
    if (!(key in y)) return [`${path}.${key}: only in the type's example`];
    return differences(`${path}.${key}`, x[key], y[key]);
  });
}

async function golden(name: string): Promise<unknown> {
  const load = contracts[`../../../contracts/webhooks/${name}.json`];
  if (!load) throw new Error(`no golden file ${name}.json`);
  return load();
}

describe('types: every golden file has the keys and kinds of its type', () => {
  for (const [type, example, files] of cases) {
    for (const file of files) {
      it(`${type} matches ${file}.json`, async () => {
        expect(differences(type, example, await golden(file))).toEqual([]);
      });
    }
  }
});
