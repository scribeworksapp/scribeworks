import { Stack } from 'expo-router';
import { SetupScreen } from '../src/screens/setup/SetupScreen';

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: 'Set up' }} />
      <SetupScreen />
    </>
  );
}
