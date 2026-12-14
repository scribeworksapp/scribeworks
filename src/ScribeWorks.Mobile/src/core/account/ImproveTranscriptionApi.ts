// SCR-1425 C2: Settings › Improve transcription, which the phone reads and changes. Mirrors
// src/contracts/improve-transcription/*.json.
// shown is false when the admin switched the server off: the phone then hides every row and the wizard step.
export interface ImproveTranscriptionView {
  shown: boolean;
  joined: boolean;
  sinceLabel: string | null;
  canJoin: boolean;
  needsAudioLabel: string | null;
}

// PUT /api/settings/improve-transcription body.
export interface SetImproveTranscriptionRequest {
  joined: boolean;
}

export interface ImproveTranscriptionApi {
  // GET /api/settings/improve-transcription.
  get(): Promise<ImproveTranscriptionView>;
  // PUT /api/settings/improve-transcription. A 409 (no_audio_on_server, improve_transcription_off) is an ApiFailure of kind
  // client whose message is `<code> (409)`, as every phone HTTP client words a coded error (failureFor).
  set(joined: boolean): Promise<ImproveTranscriptionView>;
}
