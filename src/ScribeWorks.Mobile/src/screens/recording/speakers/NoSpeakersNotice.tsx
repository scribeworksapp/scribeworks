import type { FC } from 'react';
import { View } from 'react-native';

export interface NoSpeakersNoticeProps {
  hasLocalAudio: boolean;
  // The audio is on its way to the server.
  uploading: boolean;
  onUploadOnce(): void;
}

// TODO: the notice that speakers need the audio on the server replaces this empty view.
export const NoSpeakersNotice: FC<NoSpeakersNoticeProps> = () => (
  <View testID="no-speakers-notice" />
);
