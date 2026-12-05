import { api } from './client';
import type {
  DeliveriesPage,
  DeliveriesQuery,
  DeliveryDetail,
  Notices,
  RotateSecretRequest,
  ServerWebhooksPage,
  TestRequest,
  TestResult,
  WebhookEdit,
  WebhookInput,
  WebhookScope,
  WebhookSecret,
  WebhooksPage,
} from './webhooksTypes';

const base = (id: string) => `/api/webhooks/${encodeURIComponent(id)}`;
const deliveryPath = (id: string, deliveryId: string) =>
  `${base(id)}/deliveries/${encodeURIComponent(deliveryId)}`;

function queryString(query: DeliveriesQuery): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value) params.set(key, value);
  }
  const text = params.toString();
  return text ? `?${text}` : '';
}

export const webhooksApi = {
  list: () => api.get<WebhooksPage>('/api/webhooks'),
  serverList: () => api.get<ServerWebhooksPage>('/api/server-webhooks'),
  blank: (scope: WebhookScope) =>
    api.get<WebhookEdit>(`/api/webhooks/new?scope=${encodeURIComponent(scope)}`),
  get: (id: string) => api.get<WebhookEdit>(base(id)),
  create: (input: WebhookInput) => api.post<WebhookSecret>('/api/webhooks', input),
  update: (id: string, input: WebhookInput) => api.patch<WebhookEdit>(base(id), input),
  remove: (id: string) => api.del<void>(base(id)),
  rotate: (id: string, keepOld: boolean) =>
    api.post<WebhookSecret>(`${base(id)}/secret`, { keepOld } satisfies RotateSecretRequest),
  turnOn: (id: string) => api.post<void>(`${base(id)}/turn-on`),
  test: (id: string, event: string) =>
    api.post<TestResult>(`${base(id)}/test`, { event } satisfies TestRequest),
  retryNow: (id: string) => api.post<void>(`${base(id)}/retry-now`),
  deliveries: (id: string, query: DeliveriesQuery) =>
    api.get<DeliveriesPage>(`${base(id)}/deliveries${queryString(query)}`),
  delivery: (id: string, deliveryId: string) =>
    api.get<DeliveryDetail>(deliveryPath(id, deliveryId)),
  redeliver: (id: string, deliveryId: string) =>
    api.post<DeliveryDetail>(`${deliveryPath(id, deliveryId)}/redeliver`),
  notices: () => api.get<Notices>('/api/webhooks/notices'),
  seen: (noticeId: string) =>
    api.post<void>(`/api/webhooks/notices/${encodeURIComponent(noticeId)}/seen`),
};
