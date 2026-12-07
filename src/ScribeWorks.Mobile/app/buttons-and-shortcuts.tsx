import { Stack } from 'expo-router';
import { ButtonsScreen } from '../src/screens/settings/ButtonsScreen';

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: 'Buttons and shortcuts' }} />
      <ButtonsScreen />
    </>
  );
}
