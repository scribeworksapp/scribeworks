import type { AgentsApi, AgentsPage } from './agentsApi';

// Mirrors the C3 golden src/contracts/agents/agents-page.json.
export const fakeAgentsPage: AgentsPage = {
  mcpUrl: 'https://scribe.example.com/mcp',
  enabled: true,
  canSwitch: true,
  summaryLabel: 'Claude used today 10:41',
  agents: [
    {
      id: '7c1e9a52-3b84-4d6f-a0e1-52f8c4b97d13',
      name: 'Claude',
      site: 'claude.ai',
      connectedLabel: 'Tue 2 Dec',
      lastUsedLabel: 'Today 10:41',
      status: 'active',
      canRename: true,
    },
    {
      id: 'e4a86b10-9d27-4c35-8f1a-0b6d3e72c948',
      name: 'Cursor',
      site: 'cursor.com',
      connectedLabel: 'Mon 3 Nov',
      lastUsedLabel: 'Not used yet',
      status: 'expired',
      canRename: false,
    },
  ],
};

// Agents are connected but none has been used: the server sends its own label (D31). The text is one the phone could not invent..
export const fakeUnusedAgentsPage: AgentsPage = {
  ...fakeAgentsPage,
  summaryLabel: 'Nothing used yet 99',
  agents: fakeAgentsPage.agents.map((agent) => ({ ...agent, lastUsedLabel: 'Not used yet' })),
};

export function createFakeAgentsApi(page: AgentsPage | Error = fakeAgentsPage): AgentsApi {
  return { get: () => (page instanceof Error ? Promise.reject(page) : Promise.resolve(page)) };
}
