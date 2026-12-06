import type { AgentsView } from '../../../api/agentsTypes';

// TODO: replaced by the real panel
export function ConnectedAgentsPanel({ view }: { view: AgentsView; onChanged: () => void }) {
  return <h2 className="text-lg font-bold">Connected agents ({view.agents.length})</h2>;
}
