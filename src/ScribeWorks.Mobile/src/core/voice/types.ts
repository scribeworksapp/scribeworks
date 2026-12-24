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

export const sharedVoiceStates = ['own', 'everyone', 'paused', 'needs_consent'] as const;
// A state this build doesn't know arrives as 'unknown' (see readVoice).
export type SharedVoiceState = OrUnknown<(typeof sharedVoiceStates)[number]>;

// The consent for being named in colleagues' recordings. The server sends its words; version is "shared-1".
export interface SharedConsentView {
  version: string;
  title: string;
  // Opens signing for an existing profile; createIntro opens it when a new profile is made. The paragraphs follow either.
  intro: string;
  paragraphs: string[];
  createIntro: string;
  tickLabel: string;
  residenceLabel: string;
  residenceHelp: string;
  signLabel: string;
  agreeLabel: string;
  policyUrl: string | null;
  lawUrl: string;
}

export interface SharedNamedRecording {
  id: string;
  title: string;
}

// Where the person has been named in colleagues' recordings: at most 10, newest first.
export interface SharedNamedView {
  label: string;
  detailLabel: string;
  removeLabel: string;
  recordings: SharedNamedRecording[];
}

export interface SharedVoiceView {
  state: SharedVoiceState;
  ownLabel: string;
  everyoneLabel: string;
  noticeLabel: string | null;
  named: SharedNamedView | null;
  consent: SharedConsentView;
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
  // Null when voice profiles are off, when shared matching is off for someone who hasn't signed, and from an older server (see readVoice).
  shared: SharedVoiceView | null;
}

export interface ConsentRequest {
  version: string;
  agreed: boolean;
  signedName: string;
  locale: string;
  client: string;
  // Signs both purposes at once; leave it out to sign for My recordings only.
  shared?: SharedConsentPart | null;
}

export interface SharedConsentPart {
  version: string;
  agreed: boolean;
  livesOutside: boolean;
}

// POST /api/voice-profile/shared-consent
export interface SharedConsentRequest {
  version: string;
  agreed: boolean;
  livesOutside: boolean;
  signedName: string;
  locale: string | null;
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
