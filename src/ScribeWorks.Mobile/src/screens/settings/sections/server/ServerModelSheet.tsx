import type {
  SpeechModelOption,
  TranscriptionOptions,
} from '../../../../core/transcription/TranscriptionApi';

export interface ServerModelSheetProps {
  open: boolean;
  onClose: () => void;
  // What the server offers, and the ref this person has picked (null = the server's default).
  options: TranscriptionOptions;
  selected: string | null;
  // The person picked a model. A cloud model that needs consent opens the consent sheet first.
  onPick: (model: SpeechModelOption) => void;
}

// SCR-1557 P3: the sheet that lists the models the server offers. TODO: draw it; until then it draws nothing.
export function ServerModelSheet(props: ServerModelSheetProps) {
  void props;
  return null;
}
