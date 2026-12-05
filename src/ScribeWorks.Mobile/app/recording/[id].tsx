import { Stack } from 'expo-router';
import { RecordingScreen } from '../../src/screens/recordings/RecordingScreen';

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: 'Recording' }} />
      <RecordingScreen />
    </>
  );
}
