import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Link } from 'react-router-dom';
import { webhooksApi } from '../../api/webhooks';
import type { WebhookEdit, WebhookSecret } from '../../api/webhooksTypes';
import { InfoIcon, RotateIcon } from '../../components/icons';
import { ModalFrame } from './ModalFrame';
import { trapTab } from './SecretOnce';

type Props = { view: WebhookEdit; onRotated: (secret: WebhookSecret) => void };

// W8's secret row, W9's rotate dialog and S15: only the hint is ever shown here; a new secret goes to onRotated.
export function SecretPanel({ view, onRotated }: Props) {
  const [asking, setAsking] = useState(false);
  const [keepOld, setKeepOld] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    setAsking(false);
    setKeepOld(true);
    setError(null);
  };

  const rotate = async () => {
    if (view.id === null) return;
    setBusy(true);
    setError(null);
    try {
      const secret = await webhooksApi.rotate(view.id, keepOld);
      setAsking(false);
      setKeepOld(true);
      onRotated(secret);
    } catch {
      setError("Couldn't rotate the secret. The old one still works. Try again.");
    }
    setBusy(false);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key === 'Escape') close();
    else if (event.key === 'Enter' && event.target instanceof HTMLInputElement)
      event.preventDefault();
    else trapTab(event);
  };

  return (
    <section aria-labelledby="secret-title" className="grid gap-2">
      <h3 id="secret-title" className="font-bold text-ink">
        Signing secret
      </h3>
      <div className="flex items-center gap-3 rounded-panel border border-dashed border-edge-strong bg-ground p-2.5">
        <code
          data-testid="secret-hint"
          className="min-w-0 flex-1 rounded-md border border-edge bg-panel px-2 py-1.5 font-mono text-sm font-bold break-all text-ink"
        >
          {view.secretHint}
        </code>
        <button
          type="button"
          className="btn-ghost gap-1.5"
          disabled={view.id === null}
          onClick={() => setAsking(true)}
        >
          <RotateIcon size={16} />
          Rotate
        </button>
      </div>
      {view.oldSecretStopsLabel !== null && (
        <p data-testid="old-secret-stops" className="text-meta text-ink">
          {view.oldSecretStopsLabel}
        </p>
      )}
      <p className="text-meta text-ink-muted">
        Shown once, when the webhook was added. Rotating gives a new secret; the old one keeps
        signing too for 24 hours so you can switch over. Your receiver can{' '}
        <Link to="/settings/webhooks/verify" className="font-bold text-signal-text">
          check the signature
        </Link>
        .
      </p>
      {error !== null && !asking && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      {asking && (
        <ModalFrame>
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="rotate-title"
            className="panel grid w-full max-w-[34rem] gap-4 p-6 shadow-2xl"
            onKeyDown={onKeyDown}
          >
            <h4 id="rotate-title" className="text-lg font-bold text-ink">
              Rotate the signing secret?
            </h4>
            <p className="text-meta text-ink-muted">
              ScribeWorks makes a new secret and shows it once. For the next 24 hours each delivery
              is signed with both the old and the new secret, so you can update your receiver
              without losing any.
            </p>
            <p className="flex items-start gap-2 rounded-panel bg-info-soft p-3 text-meta text-info">
              <span className="mt-0.5 shrink-0">
                <InfoIcon size={16} />
              </span>
              <span>
                If the old secret leaked, choose &quot;Stop the old one now&quot; instead.
                Deliveries your receiver can&apos;t check will fail until you update it.
              </span>
            </p>
            <fieldset className="grid gap-2">
              <legend className="sr-only">What happens to the old secret</legend>
              {[
                { keep: true, text: 'Keep the old one working for 24 hours' },
                { keep: false, text: 'Stop the old one now' },
              ].map((choice) => (
                <label
                  key={choice.text}
                  className={`flex cursor-pointer items-center gap-3 rounded-panel border px-3 py-2.5 font-bold text-ink ${keepOld === choice.keep ? 'border-ink ring-1 ring-ink' : 'border-edge'}`}
                >
                  <input
                    type="radio"
                    name="keep-old"
                    className="accent-ink"
                    autoFocus={choice.keep}
                    checked={keepOld === choice.keep}
                    onChange={() => setKeepOld(choice.keep)}
                  />
                  {choice.text}
                </label>
              ))}
            </fieldset>
            {error !== null && (
              <p role="alert" className="text-meta text-danger">
                {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={close}>
                Cancel
              </button>
              <button
                type="button"
                className="btn-signal"
                disabled={busy}
                onClick={() => void rotate()}
              >
                <RotateIcon size={16} />
                Rotate secret
              </button>
            </div>
          </div>
        </ModalFrame>
      )}
    </section>
  );
}
