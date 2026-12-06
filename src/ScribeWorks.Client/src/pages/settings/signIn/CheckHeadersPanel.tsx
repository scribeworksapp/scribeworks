import { useCallback, useEffect, useRef, useState } from 'react';
import { checkSignIn } from '../../../api/signInSettings';
import type { SignInCheck, SignInCheckOutcome } from '../../../api/signInSettingsTypes';

const MARK: Record<SignInCheckOutcome, { glyph: string; words: string; tone: string }> = {
  passed: { glyph: '✓', words: 'Passed', tone: 'text-ok' },
  failed: { glyph: '✕', words: 'Failed', tone: 'text-danger' },
  not_checked: { glyph: 'ⓘ', words: 'Not checked', tone: 'text-ink-muted' },
};

// Check headers (W15, and W16 when a check fails): what this request carried. A failure shows an icon and words.
export function CheckHeadersPanel() {
  const [check, setCheck] = useState<SignInCheck | null>(null);
  const [error, setError] = useState(false);
  const seq = useRef(0);
  const mounted = useRef(true);

  const load = useCallback(() => {
    const id = ++seq.current;
    checkSignIn().then(
      (view) => {
        if (mounted.current && id === seq.current) {
          setCheck(view);
          setError(false);
        }
      },
      () => {
        if (mounted.current && id === seq.current) setError(true);
      },
    );
  }, []);
  useEffect(() => {
    mounted.current = true;
    load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  return (
    <section aria-labelledby="signin-check-title" className="panel grid gap-3 p-6">
      <div className="flex items-start justify-between gap-3">
        <h2 id="signin-check-title" className="text-lg font-bold text-ink">
          Check headers
        </h2>
        <button type="button" className="btn-ghost" onClick={load}>
          Check again
        </button>
      </div>
      <p className="text-meta text-ink-muted">
        What your last request carried, and what ScribeWorks made of it. The token itself is never
        shown.
      </p>
      {error && (
        <p role="alert" className="text-meta text-danger">
          Couldn't run the check. Try again.
        </p>
      )}
      {check === null && !error && <p className="text-meta text-ink-muted">Checking…</p>}
      {check?.problem && (
        <div
          role="alert"
          data-testid="signin-problem"
          className="rounded-panel bg-danger-soft px-4 py-3 text-meta text-danger"
        >
          <p className="font-bold">
            <span aria-hidden="true">⚠ </span>
            {check.problem.title}
          </p>
          <p>{check.problem.advice}</p>
        </div>
      )}
      {check && (
        <div className="overflow-hidden rounded-panel border border-edge">
          <table className="w-full border-collapse text-meta">
            <tbody>
              {check.checks.map((c, index) => {
                const mark = MARK[c.outcome];
                return (
                  <tr
                    key={c.name}
                    data-testid="signin-check-row"
                    data-outcome={c.outcome}
                    className={index === 0 ? '' : 'border-t border-edge'}
                  >
                    <td className={`w-8 px-3 py-2.5 ${mark.tone}`}>
                      <span aria-hidden="true">{mark.glyph}</span>
                      <span className="sr-only">{mark.words}</span>
                    </td>
                    <th scope="row" className="w-36 py-2.5 text-left font-normal text-ink-muted">
                      {c.label}
                    </th>
                    <td className="px-3 py-2.5 font-mono text-ink">{c.detail}</td>
                  </tr>
                );
              })}
              <tr
                data-testid="signin-signed-in-by"
                className={check.checks.length === 0 ? '' : 'border-t border-edge'}
              >
                <td className="w-8 px-3 py-2.5 text-ok">
                  <span aria-hidden="true">✓</span>
                  <span className="sr-only">Passed</span>
                </td>
                <th scope="row" className="w-36 py-2.5 text-left font-normal text-ink-muted">
                  Signed in by
                </th>
                <td className="px-3 py-2.5 text-ink">{check.signedInBy}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
