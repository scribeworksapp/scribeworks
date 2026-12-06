import { useState } from 'react';
import type { AgentsView } from '../../../api/agentsTypes';
import { stubContract } from '../../../test-support/stubContract';
import { AgentsSection } from './AgentsSection';

// The story's globals, for its spec to read and drive.
export type ConnectedStoryWindow = {
  // Each request as "METHOD path".
  calls: string[];
  // Status the revoke answers with.
  revokeStatus: number;
  // Agents the next GET lists, after the golden ones.
  removed: string[];
};

const CLAUDE = '7c1e9a52-3b84-4d6f-a0e1-52f8c4b97d13';

// Mounts the agents section with C3's golden files. A revoked agent leaves later reads of the list.
export function ConnectedAgentsPanelStory({ empty = false }: { empty?: boolean }) {
  useState(() => {
    const story = window as unknown as ConnectedStoryWindow;
    story.calls = [];
    story.revokeStatus = 204;
    story.removed = [];
    stubContract({
      'GET /api/agents': empty ? 'agents/agents-page-empty.json' : 'agents/agents-page.json',
      [`DELETE /api/agents/${CLAUDE}`]: { status: 204 },
    });
    const stubbed = globalThis.fetch;
    globalThis.fetch = async (input, init) => {
      const method = init?.method ?? 'GET';
      const url = String(input);
      story.calls.push(`${method} ${url}`);
      if (method === 'DELETE' && story.revokeStatus !== 204) {
        if (story.revokeStatus === 404) story.removed.push(url);
        return Response.json({ error: 'No agent with that id.' }, { status: story.revokeStatus });
      }
      const response = await stubbed(input, init);
      if (method === 'DELETE') story.removed.push(url);
      if (method !== 'GET' || url !== '/api/agents' || story.removed.length === 0) return response;
      const body = (await response.json()) as AgentsView;
      return Response.json({
        ...body,
        agents: body.agents.filter((a) => !story.removed.some((r) => r.endsWith(a.id))),
      });
    };
  });
  return <AgentsSection />;
}
