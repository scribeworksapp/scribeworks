import { useEffect, useState } from 'react';
import type { WebhookEdit, WebhookSecret } from '../../api/webhooksTypes';
import { webhooksApi } from '../../api/webhooks';
import { stubWebhooks, logCalls } from '../../test-support/webhookStubs';
import { SecretPanel } from './SecretPanel';

export type SecretPanelWindow = { calls: string[]; bodies: string[]; rotated: WebhookSecret[] };

// Mounts the secret panel on the golden edit view. Rotate is stubbed by the golden file, or fails when the page asks.
export function SecretPanelStory({
  withoutOldLabel = false,
  failRotate = false,
}: {
  withoutOldLabel?: boolean;
  failRotate?: boolean;
}) {
  const [rotated, setRotated] = useState<WebhookSecret[]>([]);
  useState(() => {
    const story = window as unknown as SecretPanelWindow;
    story.bodies = [];
    stubWebhooks(failRotate ? { 'POST /api/webhooks/wh_7Hc2Lq/secret': { status: 500 } } : {});
    story.calls = logCalls();
    const inner = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      if (typeof init?.body === 'string') story.bodies.push(init.body);
      return inner(input, init);
    };
  });
  useEffect(() => {
    (window as unknown as SecretPanelWindow).rotated = rotated;
  }, [rotated]);
  const [golden, setGolden] = useState<WebhookEdit | null>(null);
  useEffect(() => {
    void webhooksApi.get('wh_7Hc2Lq').then(setGolden);
  }, []);
  if (golden === null) return null;
  const view = {
    ...golden,
    oldSecretStopsLabel: withoutOldLabel ? null : golden.oldSecretStopsLabel,
  };
  return <SecretPanel view={view} onRotated={(s) => setRotated((r) => [...r, s])} />;
}
