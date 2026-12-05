import type { SessionStore } from '../core/session/SessionStore';
import type { WebhooksApi } from '../core/webhooks/WebhooksApi';
import { expoHttpPorts } from '../upload/expoHttpPorts';
import { createHttpWebhooksApi } from '../webhooks/httpWebhooksApi';

export function createWebhooks(session: SessionStore): WebhooksApi {
  return createHttpWebhooksApi(session, expoHttpPorts);
}
