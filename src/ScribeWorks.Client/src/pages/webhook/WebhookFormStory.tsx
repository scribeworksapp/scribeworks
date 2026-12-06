import { useEffect, useState } from 'react';
import { webhooksApi } from '../../api/webhooks';
import type { WebhookEdit } from '../../api/webhooksTypes';
import type { StubRoute } from '../../test-support/stubContract';
import { logCalls, stubWebhooks } from '../../test-support/webhookStubs';
import { WebhookForm } from './WebhookForm';

// The story's globals, for its spec to read.
export type WebhookFormStoryWindow = {
  // What the form told its page: "saved", "created <secret id>" or "deleted".
  told: string[];
};

type Props = {
  // Which golden view the form starts from.
  start: 'new' | 'edit';
  // Fields to change on that view.
  patch?: Partial<WebhookEdit>;
  // Answers every save with this error, as the API does: { error: sentence }.
  failWith?: { status: number; error: string };
  // Routes to change or add on top of the golden files.
  routes?: Record<string, StubRoute>;
};

// Mounts the webhook form for its component test, with the network answered by the golden files. Requests are logged
// on window.calls and what the form tells its page on window.told.
export function WebhookFormStory({ start, patch, failWith, routes }: Props) {
  const [view, setView] = useState<WebhookEdit | null>(null);
  useState(() => {
    stubWebhooks(routes);
    logCalls();
    if (failWith) {
      const inner = globalThis.fetch;
      globalThis.fetch = (input, init) =>
        init?.method === 'POST' || init?.method === 'PATCH'
          ? Promise.resolve(Response.json({ error: failWith.error }, { status: failWith.status }))
          : inner(input, init);
    }
    (window as unknown as WebhookFormStoryWindow).told = [];
  });
  useEffect(() => {
    const read = start === 'new' ? webhooksApi.blank('user') : webhooksApi.get('wh_7Hc2Lq');
    void read.then((golden) => setView({ ...golden, ...patch }));
  }, [start, patch]);

  if (view === null) return null;
  const told = (text: string) => (window as unknown as WebhookFormStoryWindow).told.push(text);
  return (
    <WebhookForm
      view={view}
      onSaved={() => told('saved')}
      onCreated={(secret) => told(`created ${secret.id}`)}
      onDeleted={() => told('deleted')}
    />
  );
}
