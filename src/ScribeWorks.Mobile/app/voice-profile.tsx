import { Stack } from 'expo-router';
import { VoiceProfileScreen } from '../src/screens/voice/VoiceProfileScreen';

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: 'Voice profile' }} />
      <VoiceProfileScreen />
    </>
  );
}
