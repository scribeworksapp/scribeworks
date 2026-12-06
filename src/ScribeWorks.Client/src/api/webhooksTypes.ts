// H3-H5: webhooks on the web. Labels are pre-formatted by the server; no Date objects in the SPA.
export type Status = { kind: string; label: string };

export type WebhookRow = {
  id: string;
  name: string;
  urlLabel: string;
  eventsLabel: string;
  events: string[];
  status: Status;
  lastDeliveryLabel: string | null;
};

export type ServerWebhookNote = {
  name: string;
  host: string;
  eventsLabel: string;
  contentLabel: string;
  addedBy: string;
};

// GET /api/webhooks
export type WebhooksPage = {
  serverName: string;
  rows: WebhookRow[];
  serverWebhooks: ServerWebhookNote[];
};

export type ServerWebhookRow = WebhookRow & { contentLabel: string };

export type TurnedOffNote = { webhookId: string; title: string; text: string };

// GET /api/server-webhooks (Admin)
export type ServerWebhooksPage = {
  peopleLabel: string;
  rows: ServerWebhookRow[];
  turnedOff: TurnedOffNote[];
};

export type EventOption = {
  type: string;
  description: string;
  selected: boolean;
  available: boolean;
  offLabel: string | null;
  offHint: string | null;
};

// Both bodies are pretty-printed JSON.
export type PayloadSample = { type: string; withLinks: string; withText: string };

export type WebhookScope = 'user' | 'server';

// GET /api/webhooks/new?scope= and GET /api/webhooks/{id}
export type WebhookEdit = {
  id: string | null;
  name: string;
  url: string;
  scope: WebhookScope;
  canChooseScope: boolean;
  events: EventOption[];
  includeText: boolean;
  active: boolean;
  status: Status | null;
  secretHint: string | null;
  oldSecretStopsLabel: string | null;
  deliveriesCount: number;
  samples: PayloadSample[];
};

// POST /api/webhooks and PATCH /api/webhooks/{id} (scope is ignored on PATCH)
export type WebhookInput = {
  name: string;
  url: string;
  scope: WebhookScope;
  events: string[];
  includeText: boolean;
  active: boolean;
};

// The 201 of POST /api/webhooks and the 200 of POST /api/webhooks/{id}/secret
export type WebhookSecret = { id: string; secret: string };

// POST /api/webhooks/{id}/secret
export type RotateSecretRequest = { keepOld: boolean };

// POST /api/webhooks/{id}/test
export type TestRequest = { event: string };

export type TestResult = {
  delivered: boolean;
  statusLabel: string;
  hint: string | null;
  deliveryId: string;
};

// GET /api/webhooks/summary (only the phone calls it)
export type WebhooksSummary = {
  mineOn: number;
  mineFailing: number;
  serverCount: number;
  settingsUrl: string;
};

export type WebhookHead = {
  id: string;
  name: string;
  isServer: boolean;
  status: Status;
  deliveriesCount: number;
};

export type LogBanner = { title: string; text: string; canRetryNow: boolean; canTurnOn: boolean };

export type DeliveryRow = {
  id: string;
  timeLabel: string;
  event: string;
  recordingTitle: string;
  httpLabel: string;
  durationLabel: string;
  triesLabel: string;
  status: Status;
  canRedeliver: boolean;
};

export type DeliveryFilter = 'all' | 'failed' | 'retrying' | 'skipped';

// GET /api/webhooks/{id}/deliveries?filter=all|failed|retrying|skipped&event=&recording=&after=
export type DeliveriesPage = {
  webhook: WebhookHead;
  banner: LogBanner | null;
  counts: { all: number; failed: number; retrying: number; skipped: number };
  events: string[];
  retentionLabel: string;
  rows: DeliveryRow[];
  shownLabel: string;
  next: string | null;
};

// The query of GET /api/webhooks/{id}/deliveries; empty values are left out.
export type DeliveriesQuery = {
  filter?: DeliveryFilter;
  event?: string;
  recording?: string;
  after?: string;
};

export type Header = { name: string; value: string; highlight: boolean };

export type TryRow = {
  number: number;
  timeLabel: string;
  httpLabel: string;
  durationLabel: string;
  note: string;
  responseHeaders: string | null;
  responseBody: string | null;
};

// GET /api/webhooks/{id}/deliveries/{deliveryId}, and the 200 of POST …/{deliveryId}/redeliver
export type DeliveryDetail = {
  id: string;
  webhook: WebhookHead;
  event: string;
  recordingTitle: string;
  recordingUrl: string | null;
  ownerName: string;
  raisedLabel: string;
  triesLabel: string;
  status: Status;
  method: string;
  url: string;
  requestHeaders: Header[];
  body: string | null;
  tries: TryRow[];
  canRedeliver: boolean;
};

export type RecordingWebhookRow = {
  webhookId: string;
  name: string;
  isServer: boolean;
  lastLabel: string;
  deliveriesUrl: string | null;
};

// The `webhooks` field of the recording page; PUT /api/recordings/{id}/webhooks { send } -> 200
export type RecordingWebhooks = { sendToWebhooks: boolean; rows: RecordingWebhookRow[] };

export type SendToWebhooksRequest = { send: boolean };

export type Notice = { id: string; title: string; text: string; logUrl: string };

// GET /api/webhooks/notices; POST /api/webhooks/notices/{id}/seen -> 204
export type Notices = { notices: Notice[] };
