import { api } from './client';
import type {
  AddProviderRequest,
  AiAlertView,
  AiSettingsView,
  DiscoverRequest,
  DiscoveryView,
  KeyCheckRequest,
  KeyCheckView,
  ModelTestRequest,
  ModelTestView,
  PickerQuery,
  PickerView,
  PrivacyRequest,
  ProviderView,
  RecordingAiView,
  SampleRecordingView,
  TaskModelRequest,
  UpdateProviderRequest,
  AiTask,
} from './aiTypes';

const base = '/api/settings/ai';

function queryString(query: PickerQuery): string {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query))
    if (value !== undefined && value !== '') params.set(key, String(value));
  const text = params.toString();
  return text ? `?${text}` : '';
}

export const aiApi = {
  settings: () => api.get<AiSettingsView>(base),
  addProvider: (request: AddProviderRequest) =>
    api.post<ProviderView>(`${base}/providers`, request),
  updateProvider: (id: string, request: UpdateProviderRequest) =>
    api.put<ProviderView>(`${base}/providers/${encodeURIComponent(id)}`, request),
  removeProvider: (id: string) => api.del<void>(`${base}/providers/${encodeURIComponent(id)}`),
  discover: (request: DiscoverRequest) => api.post<DiscoveryView>(`${base}/discover`, request),
  checkKey: (request: KeyCheckRequest) =>
    api.post<KeyCheckView>(`${base}/openrouter/check`, request),
  setTask: (task: AiTask, request: TaskModelRequest) =>
    api.put<AiSettingsView>(`${base}/tasks/${task}`, request),
  setPrivacy: (request: PrivacyRequest) => api.put<AiSettingsView>(`${base}/privacy`, request),
  alerts: () => api.get<AiAlertView[]>(`${base}/alerts`),
  models: (query: PickerQuery = {}) => api.get<PickerView>(`${base}/models${queryString(query)}`),
  samples: () => api.get<SampleRecordingView[]>(`${base}/samples`),
  testModel: (request: ModelTestRequest) => api.post<ModelTestView>(`${base}/models/test`, request),
  recording: (recordingId: string) =>
    api.get<RecordingAiView>(`/api/recordings/${encodeURIComponent(recordingId)}/ai`),
};
