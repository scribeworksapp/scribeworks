import { useState } from 'react';
import type { SignInPassThrough } from '../../../api/signInSettingsTypes';

// Paths the proxy must let through (W15). Copy as a list puts one path per line on the clipboard.
export function PassThroughPanel({ paths }: { paths: SignInPassThrough[] }) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(paths.map((p) => p.path).join('\n'));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };
  return (
    <section aria-labelledby="signin-paths-title" className="panel grid gap-3 p-6">
      <h2 id="signin-paths-title" className="text-lg font-bold text-ink">
        Paths the proxy must let through
      </h2>
      <p className="text-meta text-ink-muted">
        These don't use the proxy's browser session. Each one checks its own key, and ignores proxy
        identity.
      </p>
      <ul className="grid gap-2 text-meta">
        {paths.map((p) => (
          <li key={p.path} data-testid="signin-path" className="grid grid-cols-[auto_1fr] gap-3">
            <code className="h-fit rounded bg-ground px-1.5 py-0.5 font-mono text-ink">
              {p.path}
            </code>
            <span className="text-ink-muted">{p.why}</span>
          </li>
        ))}
      </ul>
      <div className="flex items-center gap-3">
        <button type="button" className="btn-ghost" onClick={copy}>
          Copy as a list
        </button>
        {copied && (
          <span role="status" className="text-meta text-ok">
            Copied
          </span>
        )}
      </div>
    </section>
  );
}
