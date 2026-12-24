import { createHttpAccountApi, type AccountApi } from '../account/httpAccountApi';
import { createAgentsApi, type AgentsApi } from '../agents/agentsApi';
import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import { createHttpTranscriptionApi } from '../transcription/httpTranscriptionApi';
import type { TranscriptionApi } from '../core/transcription/TranscriptionApi';
import { createHttpImproveTranscriptionApi } from '../account/httpImproveTranscriptionApi';
import type { AdminSetupApi } from '../core/admin/AdminSetupApi';
import { createHttpAdminSetupApi } from '../core/admin/httpAdminSetupApi';
import type { AiApi } from '../core/ai/AiApi';
import { createHttpAiApi } from '../core/ai/httpAiApi';
import type { ImproveTranscriptionApi } from '../core/account/ImproveTranscriptionApi';
import type { SessionStore } from '../core/session/SessionStore';
import type { RecordingsApi } from '../core/upload/RecordingsApi';
import type { VoiceProfileApi } from '../core/voice/VoiceProfileApi';
import type { WebhooksApi } from '../core/webhooks/WebhooksApi';
import type { SpeakersApi } from '../core/speakers/SpeakersApi';
import { createHttpSpeakersApi } from '../speakers/httpSpeakersApi';
import { createHttpRecordingsApi, type HttpPorts } from '../upload/httpRecordingsApi';
import { createHttpVoiceProfileApi } from '../voice/httpVoiceProfileApi';
import { createHttpWebhooksApi } from '../webhooks/httpWebhooksApi';

export interface PhoneClients {
  recordings: RecordingsApi;
  speakers: SpeakersApi;
  voiceProfile: VoiceProfileApi;
  ai: AiApi;
  adminSetup: AdminSetupApi;
  agents: AgentsApi;
  webhooks: WebhooksApi;
  account: AccountApi;
  improveTranscription: ImproveTranscriptionApi;
  transcription: TranscriptionApi;
}

// K6: the one place that builds every HTTP client the phone has, from the same factories the app uses. The journey
// (Node) builds the clients here, so what it proves is what the phone does.
export function createPhoneClients(
  session: SessionStore,
  ports: HttpPorts,
  authHeaders: AuthHeaderSource,
): PhoneClients {
  return {
    recordings: createHttpRecordingsApi(session, ports, authHeaders),
    speakers: createHttpSpeakersApi(session, ports, authHeaders),
    voiceProfile: createHttpVoiceProfileApi(session, ports, authHeaders),
    ai: createHttpAiApi(session, ports, authHeaders),
    adminSetup: createHttpAdminSetupApi(session, ports, authHeaders),
    agents: createAgentsApi(session, ports, authHeaders),
    webhooks: createHttpWebhooksApi(session, ports, authHeaders),
    account: createHttpAccountApi(session, ports, authHeaders),
    improveTranscription: createHttpImproveTranscriptionApi(session, ports, authHeaders),
    transcription: createHttpTranscriptionApi(session, ports, authHeaders),
  };
}
