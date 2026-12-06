import { View } from 'react-native';
import type { TranscriptVersion } from './useCleanup';

export interface CleanRawSwitchProps {
  // Null while the view has not loaded or the recording has no clean text.
  version: TranscriptVersion;
  hasCleanText: boolean;
  onChange: (version: TranscriptVersion) => void;
}

// P12: the Clean and Raw switch above the transcript.
// TODO: the two-button switch replaces this placeholder (hidden, so it takes no room yet).
export function CleanRawSwitch(props: CleanRawSwitchProps) {
  void props;
  return <View testID="cleanup-switch" style={{ display: 'none' }} />;
}
