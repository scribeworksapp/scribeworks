import type { OrUnknown } from '../compat/known';
import type { ServerTranscriptionStatus } from '../upload/RecordingsApi';

// SCR-1557 K6: what the phone may offer. Mirrors src/contracts/transcription/options*.json.
export const speechModelPlaces = ['server', 'cloud'] as const;
export type SpeechModelPlace = OrUnknown<(typeof speechModelPlaces)[number]>;

export interface SpeechModelOption {
  // `local/<id>` or `cloud/<providerId>/<modelId>`: the value sent as the model of a recording.
  ref: string;
  name: string;
  where: SpeechModelPlace;
  providerName: string | null;
  providerHost: string | null;
  detailLabel: string;
  languages: string[];
  isDefault: boolean;
  needsConsent: boolean;
  policyUrl: string | null;
  // The provider sends the audio on to the company that runs the model.
  passesOn: boolean;
}

export interface TranscriptionOptions {
  // False when the admin switch is off or nothing is offered: the phone shows no row (S1, S6).
  shown: boolean;
  offLabel: string | null;
  serverHost: string;
  defaultRef: string | null;
  models: SpeechModelOption[];
}

// PUT /api/settings/transcription/consent body.
export interface CloudSpeechConsentRequest {
  providerId: string;
}

// K4: POST /api/recordings/{id}/transcription body. Model null or absent = the recording's own, else the server default.
export interface TranscribeOnServerRequest {
  model?: string | null;
}

export interface TranscriptionApi {
  // GET /api/settings/transcription.
  getOptions(): Promise<TranscriptionOptions>;
  // PUT /api/settings/transcription/consent: this person agrees to send audio to that provider. Answers the options again.
  giveConsent(providerId: string): Promise<TranscriptionOptions>;
  // POST /api/recordings/{id}/transcription, 202. A 409 (transcript_busy, no_audio_on_server, server_transcription_off) is an
  // ApiFailure of kind client whose message is `<code> (409)`, as every phone HTTP client words a coded error (failureFor).
  transcribeOnServer(serverId: string, model?: string): Promise<ServerTranscriptionStatus>;
}
