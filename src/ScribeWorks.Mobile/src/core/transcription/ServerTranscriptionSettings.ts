// SCR-1557 K11: this person's own choice on this phone, kept in server-transcription.json. Off by default (D1).
export interface ServerTranscriptionSettingsValue {
  // True once the person turned on "Transcribe on the server".
  on: boolean;
  // The speech model ref they picked (K2); null = the server's default.
  model: string | null;
  // The provider ids this person agreed to send audio to (Q3). The server holds the real consent, and its
  // needsConsent decides: this list is kept per phone, so it may be another person's.
  consented: string[];
}

export const defaultServerTranscriptionSettings: ServerTranscriptionSettingsValue = {
  on: false,
  model: null,
  consented: [],
};

export interface ServerTranscriptionSettingsStore {
  // Resolves once the saved value has been read, and never rejects. Await it before deciding something on get() outside a screen.
  ready: Promise<void>;
  get(): ServerTranscriptionSettingsValue;
  set(patch: Partial<ServerTranscriptionSettingsValue>): Promise<void>;
  subscribe(listener: () => void): () => void;
}
