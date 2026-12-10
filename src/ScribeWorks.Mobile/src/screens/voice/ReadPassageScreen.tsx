import type { FC } from 'react';
import { View } from 'react-native';

export interface ReadPassageScreenProps {
  // With one, reads the three passages and then makes the profile; without one, opens straight on Test it.
  consentId?: string;
}

// TODO: reading the passages, and Test it.
export const ReadPassageScreen: FC<ReadPassageScreenProps> = () => (
  <View testID="read-passage-screen" />
);
