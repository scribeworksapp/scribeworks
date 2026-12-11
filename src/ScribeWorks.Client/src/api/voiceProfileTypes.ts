// V2: voice profile and admin shapes, field names and nullability exactly as the API sends them.
// Labels and dates arrive pre-formatted; the SPA never builds them.
export type VoiceProfileState = 'off' | 'none' | 'ready' | 'needs_remake' | 'needs_consent';

export interface VoiceConsent {
  version: string;
  title: string;
  paragraphs: string[];
  tickLabel: string;
  signLabel: string;
  agreeLabel: string;
  policyUrl: string | null;
  lawUrl: string;
}

// The `profile` object of the page: set when the person has a profile.
export interface VoiceProfileSummary {
  madeLabel: string;
  howLabel: string;
  expiresLabel: string;
  consentLabel: string;
}

export interface VoicePlace {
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
  consent: VoiceConsent;
  passages: string[];
  profile: VoiceProfileSummary | null;
  remakeLabel: string | null;
  reconsentLabel: string | null;
  places: VoicePlace[];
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

export interface ConsentRequest {
  version: string;
  agreed: boolean;
  signedName: string;
  locale: string;
  // "web", or the phone's name.
  client: string;
}

export interface ConsentResponse {
  consentId: string;
}

export interface CreateProfileRequest {
  consentId: string;
}

export type TestStrength = 'strong' | 'ok' | 'weak';

export interface TestResult {
  strength: TestStrength;
  label: string;
}

export interface AdminVoiceView {
  enabled: boolean;
  unusedMonths: number;
  policyUrl: string | null;
  checklist: string[];
  profilesLabel: string;
  turnedOnLabel: string | null;
  checklistLabel: string | null;
  keyStoreReady: boolean;
  keyStoreLabel: string | null;
  // Set only when at least one stored print can't be read: a count, never who.
  unreadableLabel: string | null;
  lawUrl: string;
}

// The four PUT bodies: turn on, turn off, months only, and (while on) a new policy URL.
export type AdminVoiceRequest =
  | { enabled: true; policyUrl: string; checklist: boolean; unusedMonths: number }
  | { enabled: false; confirm: 'DELETE' }
  | { unusedMonths: number }
  | { policyUrl: string; checklist: boolean };

export interface IsMeRequest {
  isMe: boolean;
}

export type VoiceErrorCode =
  | 'voice_profiles_off'
  | 'consent_incomplete'
  | 'consent_outdated'
  | 'consent_unknown'
  | 'bad_audio'
  | 'not_enough_speech'
  | 'no_profile'
  | 'no_device_session'
  | 'not_signed_in'
  | 'policy_url_required'
  | 'checklist_required'
  | 'confirm_required'
  | 'invalid_request'
  | 'voice_keys_missing'
  | 'speakers_busy';
