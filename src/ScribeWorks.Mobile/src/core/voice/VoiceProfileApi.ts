import type {
  ChunkResult,
  ConsentRequest,
  ConsentResponse,
  PhoneVoiceProfile,
  SharedConsentRequest,
  VoiceProfilePage,
  VoiceTestResult,
} from './types';

// The person's own voice profile calls (V2). Failures are ApiFailure.
export interface VoiceProfileApi {
  page(): Promise<VoiceProfilePage>;
  consent(request: ConsentRequest): Promise<ConsentResponse>;
  chunk(consentId: string, step: number, fileUri: string, mime: string): Promise<ChunkResult>;
  create(consentId: string): Promise<VoiceProfilePage>;
  test(fileUri: string, mime: string): Promise<VoiceTestResult>;
  // removeNames also takes the person's name off colleagues' recordings where their voice was matched.
  remove(removeNames?: boolean): Promise<VoiceProfilePage>;
  // Signs for being named in colleagues' recordings (POST /api/voice-profile/shared-consent). Fails with
  // consent_outdated, consent_incomplete, invalid_request, voice_profiles_off, shared_matching_off or no_profile.
  signShared(request: SharedConsentRequest): Promise<VoiceProfilePage>;
  // Goes back to My recordings only (POST /api/voice-profile/own-only). Fails with voice_profiles_off or no_profile.
  ownOnly(removeNames: boolean): Promise<VoiceProfilePage>;
  // have is the version the phone holds, or null.
  phoneProfile(have: string | null): Promise<PhoneVoiceProfile>;
}
