// Settings › Transcription. Mirrors K6 and K7; golden files in src/contracts/transcription.

// GET /api/settings/transcription (phone group; the web reads it only for its golden test)
export type SpeechModelOptionView = {
  ref: string;
  name: string;
  where: 'server' | 'cloud';
  providerName: string | null;
  providerHost: string | null;
  detailLabel: string;
  languages: string[];
  isDefault: boolean;
  needsConsent: boolean;
  policyUrl: string | null;
  passesOn: boolean;
};
export type TranscriptionOptionsView = {
  shown: boolean;
  offLabel: string | null;
  serverHost: string;
  defaultRef: string | null;
  models: SpeechModelOptionView[];
};

// GET /api/admin/transcription; every write answers with this whole view.
export type TranscriptionStatsView = {
  running: number;
  waiting: number;
  last7DaysLabel: string | null;
  failed: number;
};
export type LocalModelPlace = 'not_downloaded' | 'downloading' | 'in_bucket' | 'on_instance';
export type LocalModelRowView = {
  ref: string;
  id: string;
  name: string;
  languagesLabel: string;
  sizeLabel: string;
  needsLabel: string;
  place: LocalModelPlace;
  progressPct: number | null;
  offered: boolean;
  isDefault: boolean;
  canOffer: boolean;
  greyedReason: string | null;
};
export type CloudModelRowView = {
  ref: string;
  providerId: string;
  providerName: string;
  modelId: string;
  modelLabel: string;
  languagesLabel: string;
  priceLabel: string | null;
  offered: boolean;
  isDefault: boolean;
};
export type SpeechProviderView = { id: string; name: string; kindLabel: string; host: string };
export type TranscriptionAdminView = {
  enabled: boolean;
  enabledNote: string;
  stats: TranscriptionStatsView;
  localModels: LocalModelRowView[];
  memoryLabel: string;
  instancesLabel: string | null;
  storageLabel: string;
  storageNote: string | null;
  cloudAllowed: boolean;
  cloudNote: string;
  cloudModels: CloudModelRowView[];
  providers: SpeechProviderView[];
  defaultRef: string | null;
};

// GET /api/admin/transcription/cloud/available?providerId=
export type AvailableCloudModelView = {
  modelId: string;
  label: string;
  detailLabel: string;
  priceLabel: string | null;
  added: boolean;
};

// Requests
export type EnabledRequest = { enabled: boolean };
export type OfferRequest = { ref: string; offered: boolean };
export type DefaultRequest = { ref: string };
export type CloudAllowedRequest = { allowed: boolean };
export type AddCloudRequest = { providerId: string; modelId: string };
// PUT /api/settings/transcription/consent
export type ConsentRequest = { providerId: string };
// POST /api/recordings/{id}/transcription (K4). Null asks for the recording's own model, else the server's default.
export type TranscribeOnServerRequest = { model: string | null };

// The 409s a write can answer with (ErrorResponse.error).
export type TranscriptionErrorCode =
  | 'model_in_use'
  | 'not_downloaded'
  | 'too_big'
  | 'server_transcription_off'
  | 'no_audio_on_server'
  | 'transcript_busy';
