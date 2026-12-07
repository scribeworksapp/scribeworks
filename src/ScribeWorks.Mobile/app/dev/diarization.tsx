import { Stack } from 'expo-router';
import { DiarizationSpikeScreen } from '../../src/screens/dev/DiarizationSpikeScreen';

// SCR-861 spike only: scribeworks://dev/diarization. Not linked from the app.
export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: 'Diarization spike' }} />
      <DiarizationSpikeScreen />
    </>
  );
}
