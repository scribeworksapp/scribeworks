export interface SpeakerSettingsValue {
  // Find speakers on this phone (D9, D16).
  onPhone: boolean;
}

export const defaultSpeakerSettings: SpeakerSettingsValue = { onPhone: true };

export interface SpeakerSettings {
  get(): SpeakerSettingsValue;
  set(patch: Partial<SpeakerSettingsValue>): Promise<void>;
  subscribe(listener: () => void): () => void;
}
