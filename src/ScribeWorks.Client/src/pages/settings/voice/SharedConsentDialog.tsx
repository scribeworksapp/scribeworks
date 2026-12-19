import type { SharedVoiceView, VoiceProfilePage } from '../../../api/voiceProfileTypes';

export type SharedConsentDialogProps = {
  shared: SharedVoiceView;
  // The page the server answers with once the person has signed.
  onSigned: (page: VoiceProfilePage) => void;
  onClose: () => void;
};

// Stand-in: renders nothing and is mounted nowhere. W6 replaces it: the dialog that signs for being named in colleagues' recordings.
export function SharedConsentDialog(props: SharedConsentDialogProps) {
  void props;
  return null;
}
