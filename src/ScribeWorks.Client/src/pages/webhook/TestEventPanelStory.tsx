import { useEffect, useState } from 'react';
import type { WebhookEdit } from '../../api/webhooksTypes';
import { webhooksApi } from '../../api/webhooks';
import { stubWebhooks, logCalls } from '../../test-support/webhookStubs';
import { TestEventPanel } from './TestEventPanel';

// Mounts the test panel on the golden edit view, or on an unsaved one; the failed test answers the failed golden file.
export function TestEventPanelStory({
  unsaved = false,
  failed = false,
}: {
  unsaved?: boolean;
  failed?: boolean;
}) {
  useState(() => {
    stubWebhooks(
      failed ? { 'POST /api/webhooks/wh_7Hc2Lq/test': 'webhooks/test-result-failed.json' } : {},
    );
    logCalls();
  });
  const [golden, setGolden] = useState<WebhookEdit | null>(null);
  useEffect(() => {
    void webhooksApi.get('wh_7Hc2Lq').then(setGolden);
  }, []);
  if (golden === null) return null;
  const view = { ...golden, id: unsaved ? null : golden.id };
  return <TestEventPanel view={view} />;
}
