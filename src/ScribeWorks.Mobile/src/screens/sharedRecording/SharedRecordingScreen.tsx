import { Text, View } from 'react-native';
import { screenTestIds } from '../screenTestIds';

// P13: a recording someone shared, read from the server.
// TODO: draw P13 (transcript, player, Remove from my list).
export function SharedRecordingScreen() {
  return (
    <View testID={screenTestIds.sharedRecording}>
      <Text>Shared recording</Text>
    </View>
  );
}
