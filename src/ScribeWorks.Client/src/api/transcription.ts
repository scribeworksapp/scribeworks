import { counted } from '../findings/track';
import { api } from './client';
import type { TranscriptionStatus } from './recordingsTypes';
import type {
  AddCloudRequest,
  AvailableCloudModelView,
  CloudAllowedRequest,
  ConsentRequest,
  DefaultRequest,
  EnabledRequest,
  OfferRequest,
  TranscribeOnServerRequest,
  TranscriptionAdminView,
  TranscriptionOptionsView,
} from './transcriptionTypes';

const admin = '/api/admin/transcription';

// K4, K6 and K7. Every admin write answers with the whole page view.
export const transcriptionApi = {
  // K4: 202 with where the run stands. 409: transcript_busy, no_audio_on_server or server_transcription_off.
  transcribeOnServer: (id: string, body: TranscribeOnServerRequest) =>
    counted(
      'transcription.requested',
      api.post<TranscriptionStatus>(
        `/api/recordings/${encodeURIComponent(id)}/transcription`,
        body,
      ),
    ),

  options: () => api.get<TranscriptionOptionsView>('/api/settings/transcription'),
  consent: (body: ConsentRequest) =>
    api.put<TranscriptionOptionsView>('/api/settings/transcription/consent', body),

  get: () => api.get<TranscriptionAdminView>(admin),
  setEnabled: (body: EnabledRequest) => api.put<TranscriptionAdminView>(`${admin}/enabled`, body),
  download: (id: string) =>
    api.post<TranscriptionAdminView>(`${admin}/local/${encodeURIComponent(id)}/download`),
  removeLocal: (id: string) =>
    api.del<TranscriptionAdminView>(`${admin}/local/${encodeURIComponent(id)}`),
  offer: (body: OfferRequest) => api.put<TranscriptionAdminView>(`${admin}/offer`, body),
  setDefault: (body: DefaultRequest) => api.put<TranscriptionAdminView>(`${admin}/default`, body),
  setCloudAllowed: (body: CloudAllowedRequest) =>
    api.put<TranscriptionAdminView>(`${admin}/cloud-allowed`, body),
  availableCloud: (providerId: string) =>
    api.get<AvailableCloudModelView[]>(
      `${admin}/cloud/available?providerId=${encodeURIComponent(providerId)}`,
    ),
  addCloud: (body: AddCloudRequest) => api.post<TranscriptionAdminView>(`${admin}/cloud`, body),
  removeCloud: (ref: string) =>
    api.del<TranscriptionAdminView>(`${admin}/cloud?ref=${encodeURIComponent(ref)}`),
};
