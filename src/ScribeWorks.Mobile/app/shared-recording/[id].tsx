import { Stack } from 'expo-router';
import { SharedRecordingScreen } from '../../src/screens/sharedRecording/SharedRecordingScreen';

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: 'Shared recording' }} />
      <SharedRecordingScreen />
    </>
  );
}
