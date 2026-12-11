// V2 shapes the phone reads and sends. Dates and labels arrive as ready-made strings.

export type VoiceProfileState = 'off' | 'none' | 'ready' | 'needs_remake' | 'needs_consent';

export interface VoiceConsentView {
  version: string;
  title: string;
  paragraphs: string[];
  tickLabel: string;
  signLabel: string;
  agreeLabel: string;
  policyUrl: string | null;
  lawUrl: string;
}

export interface VoiceProfileSummary {
  madeLabel: string;
  howLabel: string;
  expiresLabel: string;
  consentLabel: string;
}

export interface VoiceProfilePlace {
  kind: 'server' | 'phone';
  name: string;
  current: boolean;
  stateLabel: 'Has it' | 'Gets it at next sync' | 'Removes it at next sync';
  holdsCopy: boolean;
  syncedLabel: string | null;
  detailLabel?: string | null;
}

export interface VoiceProfilePage {
  state: VoiceProfileState;
  offLabel: string | null;
  serverName: string;
  retentionLabel: string;
  deletedLabel: string | null;
  consent: VoiceConsentView;
  passages: string[];
  profile: VoiceProfileSummary | null;
  remakeLabel: string | null;
  reconsentLabel: string | null;
  places: VoiceProfilePlace[];
}

export interface ConsentRequest {
  version: string;
  agreed: boolean;
  signedName: string;
  locale: string;
  client: string;
}

export interface ConsentResponse {
  consentId: string;
}

export type ChunkReason =
  'too_quiet' | 'too_loud' | 'too_noisy' | 'clipped' | 'another_voice' | 'too_short' | 'not_alike';

export interface ChunkResult {
  step: number;
  accepted: boolean;
  reason: ChunkReason | null;
  reasonLabel: string | null;
  speechMs: number;
  totalSpeechMs: number;
  neededMs: number;
  minimumMs: number;
  ready: boolean;
}

export type VoiceTestStrength = 'strong' | 'ok' | 'weak';

export interface VoiceTestResult {
  strength: VoiceTestStrength;
  label: string;
}

// GET /api/voice-profile/phone: the only response that carries a print, base64 of little-endian float32.
export interface PhoneVoiceProfile {
  state: 'ready' | 'none' | 'off';
  version: string | null;
  modelSha: string | null;
  dim: number | null;
  print: string | null;
  matchAt: number | null;
  marginAt: number | null;
}

// What the phone keeps in secure storage. syncedAt is an ISO 8601 time.
export interface StoredPrint {
  version: string;
  modelSha: string;
  dim: number;
  print: number[];
  matchAt: number;
  marginAt: number;
  syncedAt: string;
}
