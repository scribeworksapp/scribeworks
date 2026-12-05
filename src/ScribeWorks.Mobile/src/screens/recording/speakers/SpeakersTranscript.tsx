import type { FC } from 'react';
import { View } from 'react-native';
import type { RecordingSpeakers } from '../../../core/speakers/SpeakersApi';

export interface SpeakersTranscriptProps {
  view: RecordingSpeakers;
  playheadMs: number;
  // Position of the line being played in view.segments, or -1.
  playingIndex: number;
  onSeek(ms: number): void;
  onName(speakerId: string): void;
}

// TODO: the transcript grouped into speaker turns replaces this empty view.
export const SpeakersTranscript: FC<SpeakersTranscriptProps> = () => (
  <View testID="speakers-transcript" />
);
