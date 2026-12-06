// C3: Settings > Agents. Every date is a label the server made.
export type AgentStatus = 'active' | 'expired';

export type AgentRow = {
  id: string;
  name: string;
  site: string;
  connectedLabel: string;
  // "Not used yet" when the agent has never called a tool.
  lastUsedLabel: string;
  status: AgentStatus;
  canRename: boolean;
};

// GET /api/agents (approved person, cookie or the phone's device bearer), and the 200 of PUT /api/admin/agents.
export type AgentsView = {
  mcpUrl: string;
  enabled: boolean;
  // True for admins only.
  canSwitch: boolean;
  summaryLabel: string | null;
  agents: AgentRow[];
};

// PUT /api/admin/agents (admin).
export type SetAgentsEnabledRequest = { enabled: boolean };

export type ActivityResult = 'ok' | 'notAllowed' | 'notFound' | 'failed';

export type ActivityAgent = { id: string; name: string };

export type ActivityRow = {
  id: string;
  whenLabel: string;
  agentName: string;
  tool: string;
  onLabel: string;
  result: ActivityResult;
  resultLabel: string;
  recordingUrl: string | null;
};

// GET /api/agents/activity?agent=&before=: the caller's own rows, newest first, 50 a page.
export type ActivityPage = {
  // Every connection that has rows, revoked ones too, for the filter.
  agents: ActivityAgent[];
  rows: ActivityRow[];
  nextCursor: string | null;
};
