import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { agentsApi } from '../../../api/agents';
import type { AgentsView } from '../../../api/agentsTypes';
import { ConnectedAgentsPanel } from './ConnectedAgentsPanel';
import { ConnectPanel } from './ConnectPanel';

// Settings > Agents (C3): one read of GET /api/agents feeds both panels, and a change in either re-reads it. The
// address "#connected" scrolls the connected-agents panel into view once the data has loaded, because the browser's own
// hash scroll runs before the content exists.
export function AgentsSection() {
  const [view, setView] = useState<AgentsView | null>(null);
  const [error, setError] = useState(false);
  const connected = useRef<HTMLDivElement>(null);
  const { hash } = useLocation();

  const mounted = useRef(true);
  const load = useCallback(() => {
    agentsApi.get().then(
      (next) => {
        if (mounted.current) {
          setView(next);
          setError(false);
        }
      },
      () => {
        if (mounted.current) setError(true);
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

  const loaded = view !== null;
  useEffect(() => {
    if (loaded && hash === '#connected') connected.current?.scrollIntoView();
  }, [loaded, hash]);

  if (error && !view) return <p role="alert">Couldn't load agents. Try again.</p>;
  if (!view) return null;
  return (
    <div className="grid gap-6">
      {error && <p role="alert">Couldn't refresh agents. What you see may be out of date.</p>}
      <div data-testid="connect-panel">
        <ConnectPanel view={view} onChanged={load} />
      </div>
      <div id="connected" data-testid="connected-agents" ref={connected}>
        <ConnectedAgentsPanel view={view} onChanged={load} />
      </div>
    </div>
  );
}
