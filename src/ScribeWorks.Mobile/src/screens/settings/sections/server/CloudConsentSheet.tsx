import type { SpeechModelOption } from '../../../../core/transcription/TranscriptionApi';

export interface CloudConsentSheetProps {
  open: boolean;
  onClose: () => void;
  // The cloud model the person picked, and the server that sends the audio on.
  model: SpeechModelOption;
  serverHost: string;
  // "Send to <provider>": records consent for that provider.
  onAgree: () => Promise<void>;
  // "Use a server model": closes and keeps the person on a model that runs on the server.
  onUseServerModel: () => void;
}

// SCR-1557 P4: asked once before the first recording uses a cloud speech model, and again if the provider changes (Q3).
// TODO: draw it; until then it draws nothing.
export function CloudConsentSheet(props: CloudConsentSheetProps) {
  void props;
  return null;
}
