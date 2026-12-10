import type {
  ChunkResult,
  ConsentRequest,
  ConsentResponse,
  PhoneVoiceProfile,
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
  remove(): Promise<VoiceProfilePage>;
  // have is the version the phone holds, or null.
  phoneProfile(have: string | null): Promise<PhoneVoiceProfile>;
}
