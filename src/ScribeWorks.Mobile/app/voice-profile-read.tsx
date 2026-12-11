import { Stack, useLocalSearchParams } from 'expo-router';
import { ReadPassageScreen } from '../src/screens/voice/ReadPassageScreen';

// With a consentId it reads the passages to make the profile; without one it opens on Test it.
export default function Route() {
  const { consentId } = useLocalSearchParams<{ consentId?: string }>();
  return (
    <>
      <Stack.Screen options={{ title: 'Voice profile' }} />
      <ReadPassageScreen consentId={consentId} />
    </>
  );
}
