import { View } from 'react-native';
import { screenTestIds } from '../screenTestIds';

// P11: the vocabulary on the phone. Route: app/vocabulary.tsx. No props: it reads the services.
// TODO: the vocabulary list (synced words, hint line, add word) replaces this placeholder.
export function VocabularyScreen() {
  return <View testID={screenTestIds.vocabulary} />;
}
