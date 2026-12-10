import type { VoiceProfilePage } from '../../../api/voiceProfileTypes';

export type ReadPassageFlowProps = {
  page: VoiceProfilePage;
  consentId: string;
  onDone: (page: VoiceProfilePage) => void;
  onClose: () => void;
};

// TODO: the three passage screens with the microphone and each part's check
export function ReadPassageFlow(props: ReadPassageFlowProps) {
  void props;
  return <div data-testid="read-passage-flow" />;
}
