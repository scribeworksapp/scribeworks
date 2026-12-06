import { View } from 'react-native';
import { settingsSectionTestIds } from '../screenTestIds';

// P10: the Vocabulary row and the Clean-up group of Settings, after Transcription. No props: it reads the services.
// TODO: the Vocabulary row and the clean-up switches replace this placeholder (hidden, so it takes no room yet).
export function CleanupSection() {
  return <View testID={settingsSectionTestIds.cleanup} style={{ display: 'none' }} />;
}
