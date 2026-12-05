export interface UploadSettingsValue {
  uploadAudio: boolean;
  useMobileData: boolean;
  keepAudioDays: number;
}

export const defaultUploadSettings: UploadSettingsValue = {
  uploadAudio: true,
  useMobileData: false,
  keepAudioDays: 30,
};

export interface UploadSettings {
  get(): UploadSettingsValue;
  set(patch: Partial<UploadSettingsValue>): Promise<void>;
  subscribe(listener: () => void): () => void;
}
