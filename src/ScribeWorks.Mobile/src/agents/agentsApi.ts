import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { SessionStore } from '../core/session/SessionStore';
import { createRequester, type HttpPorts } from '../upload/httpRecordingsApi';

// C3: one connected agent, as GET /api/agents returns it.
export interface AgentView {
  id: string;
  name: string;
  site: string;
  connectedLabel: string;
  lastUsedLabel: string;
  status: string;
  canRename: boolean;
}

// C3: the Settings › Agents page. The phone reads the count and summaryLabel only.
export interface AgentsPage {
  mcpUrl: string;
  enabled: boolean;
  canSwitch: boolean;
  summaryLabel: string | null;
  agents: AgentView[];
}

export interface AgentsApi {
  get(): Promise<AgentsPage>;
}

export function createAgentsApi(
  session: SessionStore,
  ports: Pick<HttpPorts, 'fetch'>,
  authHeaders: AuthHeaderSource,
): AgentsApi {
  const { send } = createRequester(session, ports, authHeaders);
  return {
    async get() {
      const { body } = await send('/api/agents');
      return JSON.parse(body) as AgentsPage;
    },
  };
}
