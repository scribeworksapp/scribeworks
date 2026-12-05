import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';

// The root of every route. Home draws its own heading, so it has no header.
export default function RootLayout() {
  return (
    <>
      <StatusBar style="auto" />
      <Stack>
        <Stack.Screen name="index" options={{ headerShown: false }} />
      </Stack>
    </>
  );
}
