import type { SessionStore } from '../core/session/SessionStore';
import type { RecordingsApi } from '../core/upload/RecordingsApi';
import { expoHttpPorts } from '../upload/expoHttpPorts';
import { createHttpRecordingsApi } from '../upload/httpRecordingsApi';

export function createApi(session: SessionStore): RecordingsApi {
  return createHttpRecordingsApi(session, expoHttpPorts);
}
