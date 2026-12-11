/* eslint-disable scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import type { FC } from 'react';
import { Text } from 'react-native';
import type { SpeakersState } from '../../../core/speakers/SpeakersApi';
import { fonts, useTheme } from '../../../theme';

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
      style={{
        color: failed ? colors.danger : colors.inkMuted,
        fontFamily: fonts.regular,
        fontSize: 15,
      }}
    >
      {failed ? "Speakers couldn't be identified. Try again on the web." : 'Identifying speakers…'}
    </Text>
  );
};
