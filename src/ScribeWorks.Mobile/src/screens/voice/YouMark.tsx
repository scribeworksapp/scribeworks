import { View } from 'react-native';
import type { SpeakerRow } from '../../core/speakers/SpeakersApi';

// TODO: the dashed You chip.
export function YouMark({ row }: { row: SpeakerRow }) {
  if (row.match !== 'suggested') return null;
  return <View testID="you-mark" />;
}
