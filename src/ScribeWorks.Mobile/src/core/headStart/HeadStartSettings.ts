// C5: the switch in Settings under When it runs.
export interface HeadStartSettingsValue {
  whileRecording: boolean;
}

export type HeadStartPlatform = 'android' | 'ios';

// Off until the phone checks pass, per platform.
export const HEAD_START_DEFAULT: Record<HeadStartPlatform, boolean> = {
  android: false,
  ios: false,
};

export function defaultHeadStartSettings(platform: HeadStartPlatform): HeadStartSettingsValue {
  return { whileRecording: HEAD_START_DEFAULT[platform] };
}

export interface HeadStartSettings {
  // Resolves once the saved value has been read.
  ready: Promise<void>;
  get(): HeadStartSettingsValue;
  set(patch: Partial<HeadStartSettingsValue>): Promise<void>;
  subscribe(listener: () => void): () => void;
}
