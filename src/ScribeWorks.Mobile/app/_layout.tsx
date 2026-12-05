import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { PipelineHost } from '../src/services/PipelineHost';
import { ServicesProvider } from '../src/services/ServicesProvider';
import { SessionGate } from '../src/services/SessionGate';

// The root of every route. The tabs draw their own headings; the stack routes set their own titles.
export default function RootLayout() {
  return (
    <ServicesProvider>
      <PipelineHost />
      <SessionGate>
        <StatusBar style="auto" />
        <Stack>
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="sign-in" />
          <Stack.Screen name="signed-in" options={{ headerShown: false }} />
          <Stack.Screen name="record" />
          <Stack.Screen name="shared" />
          <Stack.Screen name="recording/[id]" />
          <Stack.Screen name="plaud/connect" />
          <Stack.Screen name="plaud/[id]" />
        </Stack>
      </SessionGate>
    </ServicesProvider>
  );
}
