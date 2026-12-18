import { api } from './client';
import type {
  AddCloudRequest,
  AvailableCloudModelView,
  CloudAllowedRequest,
  ConsentRequest,
  DefaultRequest,
  EnabledRequest,
  OfferRequest,
  TranscriptionAdminView,
  TranscriptionOptionsView,
} from './transcriptionTypes';

const admin = '/api/admin/transcription';

// K6 and K7. Every admin write answers with the whole page view.
export const transcriptionApi = {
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
