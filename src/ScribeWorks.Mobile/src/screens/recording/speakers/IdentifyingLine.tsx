import type { FC } from 'react';
import { View } from 'react-native';
import type { SpeakersState } from '../../../core/speakers/SpeakersApi';

export interface IdentifyingLineProps {
  // queued, running or failed.
  state: SpeakersState;
}

// TODO: the line saying speakers are being found, or that finding them failed, replaces this empty view.
export const IdentifyingLine: FC<IdentifyingLineProps> = () => <View testID="identifying-line" />;
