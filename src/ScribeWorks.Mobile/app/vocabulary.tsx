import { Stack } from 'expo-router';
import { VocabularyScreen } from '../src/screens/settings/VocabularyScreen';

export default function Route() {
  return (
    <>
      <Stack.Screen options={{ title: 'Vocabulary' }} />
      <VocabularyScreen />
    </>
  );
}
