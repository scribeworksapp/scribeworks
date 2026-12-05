import { Stack } from 'expo-router';
import { SignInScreen } from '../src/screens/auth/SignInScreen';

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: 'Sign in' }} />
      <SignInScreen />
    </>
  );
}
