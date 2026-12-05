import { Stack } from 'expo-router';
import { SharedScreen } from '../src/screens/shared/SharedScreen';

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: 'Shared file' }} />
      <SharedScreen />
    </>
  );
}
