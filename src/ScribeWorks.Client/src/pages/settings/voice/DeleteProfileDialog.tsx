import type { VoiceProfilePage } from '../../../api/voiceProfileTypes';
import { Dialog } from '../../../components/Dialog';

export type DeleteProfileDialogProps = {
  page: VoiceProfilePage;
  onDone: (page: VoiceProfilePage) => void;
  onClose: () => void;
};

// TODO: the delete confirmation, with the count of phones that hold a copy
export function DeleteProfileDialog({ onClose }: DeleteProfileDialogProps) {
  return (
    <Dialog title="Delete voice profile" onClose={onClose}>
      <div data-testid="delete-profile-dialog" />
    </Dialog>
  );
}
