import { Stack } from 'expo-router';
import { SignInScreen } from '../src/screens/signIn/SignInScreen';

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: 'Sign in' }} />
      <SignInScreen />
    </>
  );
}
