import type { AgentsView } from '../../../api/agentsTypes';

// TODO: replaced by the real panel
export function ConnectPanel({ view }: { view: AgentsView; onChanged: () => void }) {
  return <h2 className="text-lg font-bold">Connect an agent: {view.mcpUrl}</h2>;
}
