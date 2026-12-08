import type { AiApi } from '../core/ai/AiApi';
import { createHttpAiApi } from '../core/ai/httpAiApi';
import type { SessionStore } from '../core/session/SessionStore';
import { expoHttpPorts } from '../upload/expoHttpPorts';

export function createAi(session: SessionStore): AiApi {
  return createHttpAiApi(session, expoHttpPorts);
}
