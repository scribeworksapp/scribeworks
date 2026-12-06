import { useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import type { WebhookSecret } from '../../api/webhooksTypes';
import { CheckIcon, CopyIcon } from '../../components/icons';
import { ModalFrame } from './ModalFrame';

type Props = { secret: WebhookSecret; title: string; onDone: () => void };

// Keeps Tab inside a dialog: from the last control it goes to the first, and back.
export function trapTab(event: KeyboardEvent<HTMLElement>) {
  if (event.key !== 'Tab') return;
  const controls = event.currentTarget.querySelectorAll<HTMLElement>(
    'button:not([disabled]), input:not([disabled]), a[href]',
  );
  if (controls.length === 0) return;
  const first = controls[0];
  const last = controls[controls.length - 1];
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault();
    first.focus();
  }
}

// W9: the signing secret, shown once. It lives only in memory: never in storage, the address or the console. Escape does
// not close it, so the secret is not lost by a stray key; Done does.
export function SecretOnce({ secret, title, onDone }: Props) {
  const [copied, setCopied] = useState(false);
  const done = useRef<HTMLButtonElement>(null);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(secret.secret);
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <ModalFrame>
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="secret-once-title"
        className="panel grid w-full max-w-[34rem] gap-4 p-6 shadow-2xl"
        onKeyDown={trapTab}
      >
        <h2 id="secret-once-title" className="text-lg font-bold text-ink">
          {title}
        </h2>
        <p className="text-meta text-ink-muted">
          This is the only time ScribeWorks shows it. Your receiver uses it to check that each
          delivery came from this server.
        </p>
        <div className="flex items-center gap-3 rounded-panel border border-dashed border-edge-strong bg-ground p-2.5">
          <code
            data-testid="secret-value"
            className="min-w-0 flex-1 rounded-md border border-edge bg-panel px-2 py-1.5 font-mono text-sm font-bold break-all text-ink"
          >
            {secret.secret}
          </code>
          <button type="button" className="btn-signal" autoFocus onClick={() => void copy()}>
            {copied ? <CheckIcon size={16} /> : <CopyIcon size={16} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
        </div>
        <p className="text-meta text-ink-muted">
          Lost it? Rotate the secret on the webhook&apos;s page. This one can&apos;t be shown again.
        </p>
        <div className="flex justify-end">
          <button ref={done} type="button" className="btn-ghost" onClick={onDone}>
            Done
          </button>
        </div>
      </div>
    </ModalFrame>
  );
}
