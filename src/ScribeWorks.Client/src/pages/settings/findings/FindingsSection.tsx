import { useContext, useEffect, useState } from 'react';
import { findingsApi } from '../../../api/findings';
import type { AdminFindingsView } from '../../../api/findingsTypes';
import { FindingsContext } from '../../../findings/FindingsContext';

const sent = [
  'The name of the feature or agent tool, and when it was used.',
  "This server's address.",
  "The person's ScribeWorks id, a random code. Only a scrambled form of it is kept.",
  'On the web: the browser, the kind of device and the language.',
  'For an agent: which app it is, whether the call worked and how long it took.',
];

// Settings > Feature counts: what is counted and sent, and the server's switch. Admins only.
export function FindingsSection() {
  const { refresh } = useContext(FindingsContext);
  const [view, setView] = useState<AdminFindingsView | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);

  useEffect(() => {
    let live = true;
    findingsApi.getAdmin().then(
      (next) => live && setView(next),
      () => live && setLoadFailed(true),
    );
    return () => {
      live = false;
    };
  }, []);

  const set = async (enabled: boolean) => {
    setBusy(true);
    setSaveFailed(false);
    try {
      setView(await findingsApi.setEnabled(enabled));
      await refresh();
    } catch {
      setSaveFailed(true);
    } finally {
      setBusy(false);
    }
  };

  if (loadFailed) {
    return (
      <p role="alert" className="text-danger">
        Couldn&apos;t load this. Try again.
      </p>
    );
  }
  if (view === null) return <p className="text-meta text-ink-muted">Loading feature counts…</p>;

  return (
    <section aria-labelledby="findings-title" className="panel grid gap-4 p-6">
      <div className="grid gap-1">
        <h2 id="findings-title" className="text-lg font-bold text-ink">
          Feature counts
        </h2>
        <p className="text-meta text-ink-muted">
          ScribeWorks counts which features people use on the web and which tools their agents call.
          The counts go to {view.collectorHost}, and help the people who make ScribeWorks decide
          what to build next. The phone app isn&apos;t counted.
        </p>
      </div>
      <div className="grid gap-1 text-meta">
        <h3 className="font-bold text-ink">What is sent</h3>
        <ul className="grid list-disc gap-1 pl-5 text-ink-dim">
          {sent.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      <p className="text-meta text-ink-dim">
        <b className="text-ink">Never sent:</b> recordings, transcripts, summaries, titles, search
        words, names and email addresses.
      </p>
      <div className="flex items-center justify-between gap-3 border-t border-edge pt-4">
        <div>
          <div id="findings-switch-label" className="font-bold text-ink">
            Count features on this server
          </div>
          <div className="text-meta text-ink-muted">
            {view.offByEnvironment
              ? "Off: set by the server's environment"
              : view.enabled
                ? 'On'
                : 'Off. Pages that are already open stop when they are loaded again.'}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={view.enabled}
          aria-labelledby="findings-switch-label"
          disabled={busy || view.offByEnvironment}
          className="btn-ghost"
          onClick={() => void set(!view.enabled)}
        >
          {view.enabled ? 'Turn off' : 'Turn on'}
        </button>
      </div>
      {saveFailed && (
        <p role="alert" className="text-meta text-danger">
          Couldn&apos;t save. Try again.
        </p>
      )}
    </section>
  );
}
