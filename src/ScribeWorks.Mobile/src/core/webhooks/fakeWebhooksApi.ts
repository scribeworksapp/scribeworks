import type { WebhooksApi, WebhooksSummary } from './WebhooksApi';

export interface FakeWebhooksApi extends WebhooksApi {
  // Calls to setSendToWebhooks, in order.
  sent: { serverId: string; send: boolean }[];
  // What summary() returns next; a test sets it.
  summaryValue: WebhooksSummary;
  // Makes every later call reject with this error; null stops failing.
  failWith: Error | null;
}

export function createFakeWebhooksApi(): FakeWebhooksApi {
  const fake: FakeWebhooksApi = {
    sent: [],
    summaryValue: {
      mineOn: 0,
      mineFailing: 0,
      serverCount: 0,
      settingsUrl: 'https://scribe.example.com/settings/webhooks',
    },
    failWith: null,
    summary: async () => {
      if (fake.failWith) throw fake.failWith;
      return { ...fake.summaryValue };
    },
    setSendToWebhooks: async (serverId, send) => {
      if (fake.failWith) throw fake.failWith;
      fake.sent.push({ serverId, send });
    },
  };
  return fake;
}
