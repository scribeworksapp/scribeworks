import { useState } from 'react';
import { Link } from 'react-router-dom';
import { CSHARP_EXAMPLE, NODE_EXAMPLE, PYTHON_EXAMPLE } from './verifyExamples';

const TABS = [
  { name: 'Node', code: NODE_EXAMPLE },
  { name: 'Python', code: PYTHON_EXAMPLE },
  { name: 'C#', code: CSHARP_EXAMPLE },
];

// W12: how to check that a delivery came from this server. Static text and code; only the host comes from the address.
export function VerifySignaturePage() {
  const [tab, setTab] = useState(0);
  const [copied, setCopied] = useState(false);
  const current = TABS[tab];

  const copy = async () => {
    await navigator.clipboard.writeText(current.code);
    setCopied(true);
  };

  return (
    <div className="grid gap-4">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm text-ink-muted">
        <Link to="/settings" className="font-bold text-signal-text">
          Settings
        </Link>
        <span aria-hidden="true">›</span>
        <Link to="/settings/webhooks" className="font-bold text-signal-text">
          Webhooks
        </Link>
        <span aria-hidden="true">›</span>
        <span>Check a signature</span>
      </nav>
      <div className="grid items-start gap-4 lg:grid-cols-[380px_minmax(0,1fr)]">
        <section className="panel grid gap-3 p-6">
          <h1 className="text-xl font-bold text-ink">
            Check that a delivery came from your server
          </h1>
          <p className="text-base text-ink-muted">
            Anyone can post to your URL. The signature proves the delivery came from{' '}
            {window.location.host} and wasn&apos;t changed on the way.
          </p>
          <ol
            data-testid="verify-steps"
            className="grid list-decimal gap-2 pl-5 text-base text-ink"
          >
            <li>Read the raw body, before any JSON parsing.</li>
            <li>
              Join <code>webhook-id</code>, <code>webhook-timestamp</code> and the body with dots.
            </li>
            <li>
              Take the HMAC-SHA256 of that with your secret (the part after <code>whsec_</code>,
              base64-decoded), as base64.
            </li>
            <li>
              Compare it with each <code>v1,…</code> value in <code>webhook-signature</code>. There
              are two while a secret is being rotated.
            </li>
            <li>
              Reject a timestamp more than 5 minutes old, and skip a <code>webhook-id</code>{' '}
              you&apos;ve already handled.
            </li>
          </ol>
          <p className="rounded-lg bg-info-soft p-3 text-base text-info">
            Or use a Standard Webhooks library: <code>standardwebhooks</code> on npm and PyPI checks
            all of this for you.
          </p>
        </section>
        <section className="panel grid gap-3 p-6" aria-labelledby="verify-example">
          <div className="flex items-center justify-between gap-3">
            <h2
              id="verify-example"
              className="text-xs font-bold uppercase tracking-wide text-ink-muted"
            >
              Example
            </h2>
            <div
              role="tablist"
              aria-label="Language"
              className="flex overflow-hidden rounded-lg border border-edge-strong"
            >
              {TABS.map((t, i) => (
                <button
                  key={t.name}
                  type="button"
                  role="tab"
                  aria-selected={i === tab}
                  onClick={() => {
                    setTab(i);
                    setCopied(false);
                  }}
                  className={`px-3 py-1 text-sm font-bold ${
                    i === tab ? 'bg-ink text-panel' : 'bg-panel text-ink-muted'
                  }`}
                >
                  {t.name}
                </button>
              ))}
            </div>
          </div>
          <pre
            role="tabpanel"
            data-testid="verify-code"
            className="overflow-x-auto rounded-lg border border-edge bg-ground p-4 font-mono text-sm text-ink"
          >
            {current.code}
          </pre>
          <div>
            <button type="button" className="btn-ghost" onClick={copy}>
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
