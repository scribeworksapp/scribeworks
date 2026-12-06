import { useEffect, useRef, useState } from 'react';
import { agentsApi } from '../../../api/agents';

// The admin's server-wide switch for agent access (S12). Turning it off asks once; turning it on does not. Connections
// are kept either way.
export function AgentsSwitch({ enabled, onChanged }: { enabled: boolean; onChanged: () => void }) {
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const turnOffNo = useRef<HTMLButtonElement>(null);

  // The dialog takes focus when it opens and hands it back to the switch when it closes.
  useEffect(() => {
    if (asking) turnOffNo.current?.focus();
  }, [asking]);
  const close = () => {
    setAsking(false);
    toggle.current?.focus();
  };

  const set = async (next: boolean) => {
    setBusy(true);
    try {
      await agentsApi.setEnabled(next);
      setError(false);
      onChanged();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
      close();
    }
  };

  return (
    <div className="grid gap-2 border-t border-edge pt-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <div id="agents-switch-label" className="font-bold text-ink">
            Agent access (MCP)
          </div>
          <div className="text-meta text-ink-muted">
            {enabled ? 'On' : "Off: agents can't connect or call tools"}
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-labelledby="agents-switch-label"
          disabled={busy}
          ref={toggle}
          className="btn-ghost"
          onClick={() => (enabled ? setAsking(true) : void set(true))}
        >
          {enabled ? 'Turn off' : 'Turn on'}
        </button>
      </div>
      {error && (
        <p role="alert" className="text-meta text-danger">
          Couldn't change agent access. Try again.
        </p>
      )}
      {asking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="agents-switch-ask"
          className="panel grid gap-3 p-4"
          onKeyDown={(event) => event.key === 'Escape' && close()}
        >
          <h3 id="agents-switch-ask" className="text-base font-bold text-ink">
            Turn off agent access?
          </h3>
          <p className="text-meta text-ink-muted">
            Agents can't connect or call tools until you turn this back on. Connections are kept.
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              className="btn-signal"
              disabled={busy}
              onClick={() => void set(false)}
            >
              Turn off
            </button>
            <button type="button" className="btn-ghost" ref={turnOffNo} onClick={close}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
