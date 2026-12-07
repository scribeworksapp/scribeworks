import type { AgentsView } from '../../../api/agentsTypes';
import { AgentsSwitch } from './AgentsSwitch';
import { CopyField } from './CopyField';
import { SetupTabs } from './SetupTabs';

// The top of Settings > Agents (W6, S12): the server's MCP address, how to add it in each client, a one-line summary of
// the agents already connected, and for admins the server-wide switch.
export function ConnectPanel({ view, onChanged }: { view: AgentsView; onChanged: () => void }) {
  const count = view.agents.length;
  return (
    <div className="grid gap-4">
      <section aria-labelledby="connect-title" className="panel grid gap-4 p-6">
        <h2 id="connect-title" className="text-lg font-bold text-ink">
          Connect an agent
        </h2>
        <p className="text-meta text-ink-muted">
          Let Claude, Cursor, ChatGPT or any MCP client search and read your recordings. You sign in
          and choose what it can do. It sees only your recordings, never anyone else's.
        </p>
        {!view.enabled && (
          <p
            role="status"
            data-testid="agents-off"
            className="rounded-panel border border-edge-strong bg-ground p-3 text-meta text-ink"
          >
            <b>Agent access is off on this server.</b> An admin turned it off. Your {count}{' '}
            {count === 1 ? 'connection is' : 'connections are'} kept.
          </p>
        )}
        <div className="grid gap-1.5">
          <div className="text-meta font-bold text-ink">Your MCP server address</div>
          <CopyField label="MCP server address" value={view.mcpUrl} />
        </div>
        <SetupTabs url={view.mcpUrl} />
        {view.canSwitch && <AgentsSwitch enabled={view.enabled} onChanged={onChanged} />}
      </section>
      <section
        aria-labelledby="connected-title"
        data-testid="agents-summary"
        className="panel grid gap-2 p-6"
      >
        <h2 id="connected-title" className="text-lg font-bold text-ink">
          Connected agents{' '}
          <span className="ml-1 inline-flex min-w-6 items-center justify-center rounded-full border border-edge-strong px-1.5 text-meta font-bold text-ink-muted">
            {count}
          </span>
        </h2>
        <p className="text-meta text-ink">
          {count === 0 ? (
            <span className="text-ink-muted">No agents connected yet.</span>
          ) : (
            <span className="text-ink-muted">
              {view.agents.map((a) => `${a.name} ${a.lastUsedLabel}`).join(' · ')}.
            </span>
          )}{' '}
          <a className="font-bold text-signal underline" href="#connected">
            Manage
          </a>
        </p>
      </section>
    </div>
  );
}
