import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { PipelineHost } from '../src/services/PipelineHost';
import { ServicesProvider } from '../src/services/ServicesProvider';
import { SessionGate } from '../src/services/SessionGate';

// The root of every route. Home draws its own heading, so it has no header.
export default function RootLayout() {
  return (
    <ServicesProvider>
      <PipelineHost />
      <SessionGate>
        <StatusBar style="auto" />
        <Stack>
          <Stack.Screen name="index" options={{ headerShown: false }} />
        </Stack>
      </SessionGate>
    </ServicesProvider>
  );
}
