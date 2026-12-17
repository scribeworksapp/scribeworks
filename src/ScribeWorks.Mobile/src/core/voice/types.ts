// V2 shapes the phone reads and sends. Dates and labels arrive as ready-made strings.

import type { OrUnknown } from '../compat/known';

export const voiceProfileStates = [
  'off',
  'none',
  'ready',
  'needs_remake',
  'needs_consent',
] as const;
// A state this build doesn't know arrives as 'unknown' (see readVoice).
export type VoiceProfileState = OrUnknown<(typeof voiceProfileStates)[number]>;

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

export const voicePlaceKinds = ['server', 'phone'] as const;

export interface VoiceProfilePlace {
  kind: OrUnknown<(typeof voicePlaceKinds)[number]>;
  name: string;
  current: boolean;
  // The server's own wording.
  stateLabel: string;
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

export const chunkReasons = [
  'too_quiet',
  'too_loud',
  'too_noisy',
  'clipped',
  'another_voice',
  'too_short',
  'not_alike',
] as const;
export type ChunkReason = OrUnknown<(typeof chunkReasons)[number]>;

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

export const voiceTestStrengths = ['strong', 'ok', 'weak'] as const;
export type VoiceTestStrength = OrUnknown<(typeof voiceTestStrengths)[number]>;

export interface VoiceTestResult {
  strength: VoiceTestStrength;
  label: string;
}

// GET /api/voice-profile/phone: the only response that carries a print, base64 of little-endian float32.
export const phoneProfileStates = ['ready', 'none', 'off'] as const;

export interface PhoneVoiceProfile {
  state: OrUnknown<(typeof phoneProfileStates)[number]>;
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
