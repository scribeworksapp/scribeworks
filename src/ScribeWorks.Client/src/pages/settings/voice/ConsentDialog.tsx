import type { VoiceConsent } from '../../../api/voiceProfileTypes';
import { Dialog } from '../../../components/Dialog';

export type ConsentDialogProps = {
  consent: VoiceConsent;
  onAgreed: (consentId: string) => void;
  onClose: () => void;
};

// TODO: the consent text, the tick, the typed name and the sign button
export function ConsentDialog({ consent, onClose }: ConsentDialogProps) {
  return (
    <Dialog title={consent.title} onClose={onClose}>
      <div data-testid="consent-dialog" />
    </Dialog>
  );
}
