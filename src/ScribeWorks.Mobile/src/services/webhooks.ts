import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { SessionStore } from '../core/session/SessionStore';
import type { WebhooksApi } from '../core/webhooks/WebhooksApi';
import { expoHttpPorts } from '../upload/expoHttpPorts';
import { createHttpWebhooksApi } from '../webhooks/httpWebhooksApi';

export function createWebhooks(session: SessionStore, authHeaders: AuthHeaderSource): WebhooksApi {
  return createHttpWebhooksApi(session, expoHttpPorts, authHeaders);
}
