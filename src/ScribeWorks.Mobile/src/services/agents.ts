import { createAgentsApi, type AgentsApi } from '../agents/agentsApi';
import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { SessionStore } from '../core/session/SessionStore';
import { expoHttpPorts } from '../upload/expoHttpPorts';

export function createAgents(session: SessionStore, authHeaders: AuthHeaderSource): AgentsApi {
  return createAgentsApi(session, expoHttpPorts, authHeaders);
}
