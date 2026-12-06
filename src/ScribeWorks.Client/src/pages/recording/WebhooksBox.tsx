import { useState } from 'react';
import { recordingApi } from '../../api/recording';
import type { RecordingWebhooks } from '../../api/webhooksTypes';
import { httpTone } from '../webhook/httpTone';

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
    <section aria-label="Webhooks" className="panel border-2 border-ink p-4">
      <h2 className="text-xs font-bold tracking-widest text-ink-muted uppercase">Webhooks</h2>
      <label className="mt-3 flex items-center justify-between gap-2 text-base font-bold text-ink">
        Send to webhooks
        <input
          type="checkbox"
          role="switch"
          className="relative h-6 w-11 shrink-0 cursor-pointer appearance-none rounded-full bg-edge-strong transition-colors before:absolute before:top-0.5 before:left-0.5 before:size-5 before:rounded-full before:bg-panel before:transition-transform checked:bg-ok checked:before:translate-x-5 disabled:opacity-60"
          checked={webhooks.sendToWebhooks}
          disabled={busy}
          onChange={(e) => void change(e.target.checked)}
        />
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
        <ul className="mt-3 grid gap-2 text-base">
          {webhooks.rows.map((row) => {
            const [code, when] = row.lastLabel.includes(' · ')
              ? [row.lastLabel.split(' · ')[0], row.lastLabel.split(' · ').slice(1).join(' · ')]
              : [null, row.lastLabel];
            const content = (
              <span className="flex items-baseline justify-between gap-3">
                <span>
                  <span className="text-ink">{row.name}</span>
                  {row.isServer && (
                    <span className="ml-2 rounded-full border border-edge-strong bg-ground px-2 py-0.5 text-xs font-bold text-ink">
                      Server
                    </span>
                  )}
                </span>
                <span className="text-meta text-ink-muted">
                  {code !== null && <span className={`font-mono ${httpTone(code)}`}>{code}</span>}
                  {code !== null && ' · '}
                  {when}
                </span>
              </span>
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
