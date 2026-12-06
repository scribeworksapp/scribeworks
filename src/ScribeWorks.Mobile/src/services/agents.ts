import { createAgentsApi, type AgentsApi } from '../agents/agentsApi';
import type { SessionStore } from '../core/session/SessionStore';
import { expoHttpPorts } from '../upload/expoHttpPorts';

export function createAgents(session: SessionStore): AgentsApi {
  return createAgentsApi(session, expoHttpPorts);
}
