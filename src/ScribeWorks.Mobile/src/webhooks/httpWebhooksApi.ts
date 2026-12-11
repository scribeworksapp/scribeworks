import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { SessionStore } from '../core/session/SessionStore';
import type { WebhooksApi, WebhooksSummary } from '../core/webhooks/WebhooksApi';
import { createRequester, type HttpPorts } from '../upload/httpRecordingsApi';

export function createHttpWebhooksApi(
  session: SessionStore,
  ports: Pick<HttpPorts, 'fetch'>,
  authHeaders: AuthHeaderSource,
): WebhooksApi {
  const { send } = createRequester(session, ports, authHeaders);
  return {
    async summary() {
      const { body } = await send('/api/webhooks/summary');
      return JSON.parse(body) as WebhooksSummary;
    },
    async setSendToWebhooks(serverId, sendValue) {
      await send(`/api/recordings/${encodeURIComponent(serverId)}/webhooks`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ send: sendValue }),
      });
    },
  };
}
