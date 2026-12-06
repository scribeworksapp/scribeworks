import { afterEach, describe, expect, it } from 'vitest';
import { expectMatchesGolden } from '../test-support/goldenShape';
import { stubContract } from '../test-support/stubContract';
import { agentsApi } from './agents';
import type { ActivityPage, AgentsView, SetAgentsEnabledRequest } from './agentsTypes';

describe('agentsTypes', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('matches the goldens', () => {
    const view: AgentsView = {
      mcpUrl: '',
      enabled: true,
      canSwitch: true,
      summaryLabel: null,
      agents: [
        {
          id: '',
          name: '',
          site: '',
          connectedLabel: '',
          lastUsedLabel: '',
          status: 'active',
          canRename: true,
        },
      ],
    };
    const activity: ActivityPage = {
      agents: [{ id: '', name: '' }],
      rows: [
        {
          id: '',
          whenLabel: '',
          agentName: '',
          tool: '',
          onLabel: '',
          result: 'ok',
          resultLabel: '',
          recordingUrl: null,
        },
      ],
      nextCursor: null,
    };
    const request: SetAgentsEnabledRequest = { enabled: false };
    expectMatchesGolden('agents/agents-page.json', view);
    expectMatchesGolden('agents/activity-page.json', activity);
    expectMatchesGolden('agents/admin-agents-request.json', request);
  });

  it('reads and writes the routes the goldens describe', async () => {
    restore = stubContract({
      'GET /api/agents': 'agents/agents-page.json',
      'DELETE /api/agents/a1': { status: 204 },
      'PUT /api/admin/agents': 'agents/agents-page.json',
      'GET /api/agents/activity': 'agents/activity-page.json',
      'GET /api/agents/activity?agent=a1&before=c1': 'agents/activity-page.json',
    });
    expect((await agentsApi.get()).agents[0].name).toBe('Claude');
    await agentsApi.revoke('a1');
    expect((await agentsApi.setEnabled(false)).mcpUrl).toContain('/mcp');
    expect((await agentsApi.activity()).rows[0].tool).toBe('get_recording');
    expect((await agentsApi.activity('a1', 'c1')).nextCursor).not.toBeNull();
  });
});
