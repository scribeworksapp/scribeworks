import { Stack } from 'expo-router';
import { PlaudConnectScreen } from '../../src/screens/plaud/PlaudConnectScreen';

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: 'Connect a recorder' }} />
      <PlaudConnectScreen />
    </>
  );
}
