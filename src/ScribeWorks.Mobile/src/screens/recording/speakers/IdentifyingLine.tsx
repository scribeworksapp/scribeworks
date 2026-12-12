import type { FC } from 'react';
import { Text } from 'react-native';
import type { SpeakersState } from '../../../core/speakers/SpeakersApi';
import { type, useTheme } from '../../../theme';

export interface IdentifyingLineProps {
  // queued, running or failed.
  state: SpeakersState;
}

export const IdentifyingLine: FC<IdentifyingLineProps> = ({ state }) => {
  const { colors } = useTheme();
  const failed = state === 'failed';
  return (
    <Text
      testID="identifying-line"
      style={[type.body, { color: failed ? colors.danger : colors.inkMuted }]}
    >
      {failed ? "Speakers couldn't be identified. Try again on the web." : 'Identifying speakers…'}
    </Text>
  );
};
