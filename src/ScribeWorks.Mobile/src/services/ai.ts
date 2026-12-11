import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { AiApi } from '../core/ai/AiApi';
import { createHttpAiApi } from '../core/ai/httpAiApi';
import type { SessionStore } from '../core/session/SessionStore';
import { expoHttpPorts } from '../upload/expoHttpPorts';

export function createAi(session: SessionStore, authHeaders: AuthHeaderSource): AiApi {
  return createHttpAiApi(session, expoHttpPorts, authHeaders);
}
