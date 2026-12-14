// C2 of SCR-1425: Settings › Improve transcription. Mirrors src/contracts/improve-transcription/*.json.
// shown is false when the admin switched the server off: Improve transcription then hides (an admin still sees Corrections,
// the page that turns it back on).
export type ImproveTranscriptionView = {
  shown: boolean;
  joined: boolean;
  sinceLabel: string | null;
  canJoin: boolean;
  needsAudioLabel: string | null;
};

// PUT /api/settings/improve-transcription. 409 no_audio_on_server, 409 improve_transcription_off.
export type SetImproveTranscriptionRequest = { joined: boolean };
