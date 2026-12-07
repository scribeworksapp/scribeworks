import { Stack } from 'expo-router';
import { LockStartScreen } from '../src/screens/settings/LockStartScreen';

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: 'Lock screen start' }} />
      <LockStartScreen />
    </>
  );
}
