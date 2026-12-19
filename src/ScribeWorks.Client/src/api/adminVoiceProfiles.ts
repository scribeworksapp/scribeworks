// V2: the admin's voice profile switch. Both calls answer with the same view; a failure rejects with
// the ApiError the client throws (policy_url_required, checklist_required, confirm_required,
// invalid_request, voice_keys_missing).
import { api } from './client';
import type { AdminSharedRequest, AdminVoiceRequest, AdminVoiceView } from './voiceProfileTypes';

export const getAdminVoice = () => api.get<AdminVoiceView>('/api/admin/voice-profiles');

export const setAdminVoice = (request: AdminVoiceRequest) =>
  api.put<AdminVoiceView>('/api/admin/voice-profiles', request);

// Shared matching's switch, checklist and places. Rejects with checklist_required, places_required, invalid_request
// or voice_profiles_off.
export const setAdminShared = (request: AdminSharedRequest) =>
  api.put<AdminVoiceView>('/api/admin/voice-profiles/shared', request);
