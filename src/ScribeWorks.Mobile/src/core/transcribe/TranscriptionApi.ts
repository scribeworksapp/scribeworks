// POST /api/transcriptions: one phrase of a recording, sent to the server to be transcribed by the speech model an admin set
// in Settings › AI. Whatever status the server answers comes back as it is, so the decoder can tell a busy provider from a
// refused key. Signed out is ApiFailure('unauthorized') and no connection is ApiFailure('offline').
export interface TranscriptionApi {
  transcribe(body: string, signal?: AbortSignal): Promise<{ status: number; body: string }>;
}
