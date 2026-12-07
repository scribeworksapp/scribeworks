import { Stack } from 'expo-router';
import { PlaudDeviceScreen } from '../../src/screens/plaud/PlaudDeviceScreen';

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: 'Recorder' }} />
      <PlaudDeviceScreen />
    </>
  );
}
