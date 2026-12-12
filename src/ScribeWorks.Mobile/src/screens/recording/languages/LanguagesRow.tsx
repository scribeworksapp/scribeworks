import type { LocalRecording, Segment } from '../../../core/recordings/types';

export interface LanguagesRowProps {
  rec: LocalRecording;
  segments: Segment[];
}

// The "Heard" row of the details sheet, under "Transcribed". Draws nothing yet.
// TODO: draw the languages the recording was heard in, with their shares.
export function LanguagesRow(props: LanguagesRowProps) {
  void props;
  return null;
}
