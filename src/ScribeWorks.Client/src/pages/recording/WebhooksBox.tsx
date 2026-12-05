import { useState } from 'react';
import { recordingApi } from '../../api/recording';
import type { RecordingWebhooks } from '../../api/webhooksTypes';

type Props = {
  recordingId: string;
  webhooks: RecordingWebhooks;
  onChange: (webhooks: RecordingWebhooks) => void;
};

// The recording page's Webhooks box: the "Send to webhooks" switch and the webhooks that got this recording.
export function WebhooksBox({ recordingId, webhooks, onChange }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function change(send: boolean) {
    setBusy(true);
    setError(null);
    try {
      onChange(await recordingApi.setSendToWebhooks(recordingId, send));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not change this. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Webhooks" className="panel p-4">
      <h2 className="text-xs font-bold tracking-widest text-ink-muted uppercase">Webhooks</h2>
      <label className="mt-3 flex items-center gap-2 text-sm font-bold text-ink">
        <input
          type="checkbox"
          role="switch"
          checked={webhooks.sendToWebhooks}
          disabled={busy}
          onChange={(e) => void change(e.target.checked)}
        />
        Send to webhooks
      </label>
      {error !== null && (
        <p role="alert" data-testid="webhooks-box-error" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
      {!webhooks.sendToWebhooks ? (
        <p className="mt-3 text-sm text-ink-muted">
          Nothing about this recording is sent to webhooks.
        </p>
      ) : webhooks.rows.length === 0 ? (
        <p className="mt-3 text-sm text-ink-muted">No webhook has been sent this recording yet.</p>
      ) : (
        <ul className="mt-3 grid gap-2 text-sm">
          {webhooks.rows.map((row) => {
            const content = (
              <>
                <span className="font-bold text-ink">{row.name}</span>
                {row.isServer && (
                  <span className="ml-2 rounded-full border border-edge-strong bg-ground px-2 py-0.5 text-xs font-bold text-ink-muted">
                    Server
                  </span>
                )}
                <span className="block text-ink-muted">{row.lastLabel}</span>
              </>
            );
            return (
              <li key={row.webhookId} data-testid="webhooks-box-row">
                {row.deliveriesUrl === null ? (
                  content
                ) : (
                  <a href={row.deliveriesUrl} className="block hover:underline">
                    {content}
                  </a>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
