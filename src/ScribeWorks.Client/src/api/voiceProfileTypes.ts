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

export type SharedState = 'own' | 'everyone' | 'paused' | 'needs_consent';

// The consent text for being named in colleagues' recordings. The server sends its words; Version is "shared-1".
export interface SharedConsentBlock {
  version: string;
  title: string;
  // Opens the signing of an existing profile; createIntro opens it when a new profile is made, and the paragraphs follow either.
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

// Where the person has been named in colleagues' recordings: at most 10 recordings, newest first.
export interface SharedNamedView {
  label: string;
  detailLabel: string;
  removeLabel: string;
  recordings: SharedNamedRecording[];
}

// Null on the page when voice profiles are off, and when shared matching is off for someone who hasn't signed.
// An older server sends no `shared` at all.
export interface SharedVoiceView {
  state: SharedState;
  ownLabel: string;
  everyoneLabel: string;
  noticeLabel: string | null;
  named: SharedNamedView | null;
  consent: SharedConsentBlock;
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
  shared: SharedVoiceView | null;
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

// POST /api/voice-profile/own-only
export interface OwnOnlyRequest {
  removeNames: boolean;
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
  // Null while voice profiles are off, and from an older server.
  shared: AdminSharedView | null;
}

export interface AdminSharedView {
  enabled: boolean;
  places: string[];
  checklist: string[];
  coversLabel: string;
  turnedOnLabel: string | null;
  checklistLabel: string | null;
  signedLabel: string;
  signedCount: number;
  profileCount: number;
}

// PUT /api/admin/voice-profiles/shared: turn on, turn off, or (while on) a new list of places.
export type AdminSharedRequest =
  | { enabled: true; places: string[]; checklist: boolean }
  | { enabled: false }
  | { places: string[] };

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
  | 'places_required'
  | 'shared_matching_off'
  | 'confirm_required'
  | 'invalid_request'
  | 'voice_keys_missing'
  | 'speakers_busy';
