import type { FC } from 'react';
import { View } from 'react-native';
import type { SpeakerNameSuggestion, SpeakerRow } from '../../../core/speakers/SpeakersApi';

export interface NameSpeakerSheetProps {
  // The speaker being named; null while the sheet is closed.
  speaker: SpeakerRow | null;
  audio: {
    localUri: string | null;
    remoteUrl: string | null;
    // The sign-in header to play remoteUrl with.
    headers: Record<string, string>;
  };
  names(prefix: string): Promise<SpeakerNameSuggestion[]>;
  // Rejects with the ApiFailure when the server refuses or can't be reached; the sheet decides what to show.
  onSave(name: string): Promise<void>;
  onClose(): void;
}

// TODO: the sheet to hear samples and name the speaker replaces this empty view.
export const NameSpeakerSheet: FC<NameSpeakerSheetProps> = () => (
  <View testID="name-speaker-sheet" />
);
