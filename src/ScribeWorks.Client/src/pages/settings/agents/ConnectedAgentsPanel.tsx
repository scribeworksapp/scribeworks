import { Fragment, useState } from 'react';
import { Link } from 'react-router-dom';
import { agentsApi } from '../../../api/agents';
import type { AgentRow, AgentsView } from '../../../api/agentsTypes';
import { ApiError } from '../../../api/client';
import { ServerIcon } from '../../../components/icons';
import { WarnIcon } from '../../../components/icons/WarnIcon';

const HEADERS = ['Agent', 'Connected', 'Last used', 'Can'];

// Settings > Agents > Connected agents (C3, W7): one row per agent. Revoke asks inline first, then calls DELETE and
// re-reads the page. A 404 means the row is already gone, so it re-reads too.
export function ConnectedAgentsPanel({
  view,
  onChanged,
}: {
  view: AgentsView;
  onChanged: () => void;
}) {
  const [asking, setAsking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const revoke = async (agent: AgentRow) => {
    try {
      await agentsApi.revoke(agent.id);
    } catch (e) {
      if (!(e instanceof ApiError && e.status === 404)) {
        setError(`Couldn't revoke ${agent.name}. Try again.`);
        return;
      }
    }
    setError(null);
    setAsking(null);
    onChanged();
  };

  return (
    <section aria-labelledby="connected-agents-title" className="panel grid gap-3 p-6">
      <h2 id="connected-agents-title" className="text-lg font-bold text-ink">
        Connected agents
      </h2>
      <p className="text-meta text-ink-muted">
        Agents you have allowed. Each one sees only your recordings. Revoking one stops it at once.
        You can connect it again later.
      </p>
      {error !== null && (
        <p role="alert" data-testid="agents-error" className="text-meta text-danger">
          {error}
        </p>
      )}
      {view.agents.length === 0 ? (
        <p data-testid="agents-empty" className="text-meta text-ink-muted">
          No agents are connected yet.
        </p>
      ) : (
        <div className="overflow-hidden rounded-panel border border-edge">
          <table className="w-full border-collapse text-meta">
            <thead>
              <tr className="bg-ground text-left text-xs font-bold tracking-wider text-ink-muted uppercase">
                {HEADERS.map((h) => (
                  <th key={h} scope="col" className="px-3 py-2.5 font-bold">
                    {h}
                  </th>
                ))}
                <th scope="col" className="px-3 py-2.5">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {view.agents.map((agent) => (
                <Fragment key={agent.id}>
                  <tr data-testid="agent" className="border-t border-edge">
                    <td className="px-3 py-2.5">
                      <span className="inline-flex items-center gap-2">
                        <ServerIcon className="size-4 text-ink-muted" />
                        <span data-testid="agent-name" className="font-bold text-ink">
                          {agent.name}
                        </span>
                        <span className="text-ink-muted">{agent.site}</span>
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-ink">{agent.connectedLabel}</td>
                    <td data-testid="agent-last-used" className="px-3 py-2.5 text-ink">
                      {agent.status === 'expired' ? (
                        <span className="text-danger">Sign-in expired</span>
                      ) : (
                        agent.lastUsedLabel
                      )}
                    </td>
                    <td data-testid="agent-can" className="px-3 py-2.5 text-ink">
                      {agent.canRename ? 'Read · Rename' : 'Read'}
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Link
                        className="mr-4 font-bold text-signal"
                        to={`/settings/agents/activity?agent=${encodeURIComponent(agent.id)}`}
                        aria-label={`Activity for ${agent.name}`}
                      >
                        Activity
                      </Link>
                      <button
                        type="button"
                        className="font-bold text-danger"
                        aria-label={`Revoke ${agent.name}`}
                        onClick={() => setAsking(agent.id)}
                      >
                        Revoke
                      </button>
                    </td>
                  </tr>
                  {asking === agent.id && (
                    <tr data-testid="agent-confirm" className="border-t border-edge bg-danger/10">
                      <td colSpan={4} className="px-3 py-2.5 text-danger">
                        <span className="inline-flex items-center gap-2">
                          <WarnIcon className="size-4" />
                          <span>
                            <strong>Revoke {agent.name}?</strong> Its next call fails and it has to
                            sign in again.
                          </span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap">
                        <button
                          type="button"
                          className="btn-ghost mr-2"
                          onClick={() => setAsking(null)}
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          className="inline-flex items-center rounded-panel border border-danger px-3 py-1.5 text-meta font-medium text-danger"
                          onClick={() => void revoke(agent)}
                        >
                          Revoke {agent.name}
                        </button>
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="text-meta text-ink-muted">
        &quot;Connected&quot; is when you pressed Allow. The name and site come from the agent when
        it registers, and the consent screen showed you the same ones.
      </p>
    </section>
  );
}
