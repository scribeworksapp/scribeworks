import { useState } from 'react';
import { deleteVoiceProfile } from '../../../api/voiceProfile';
import type { VoiceProfilePage } from '../../../api/voiceProfileTypes';
import { Dialog } from '../../../components/Dialog';
import { TrashIcon } from '../../../components/icons';
import { ApiError } from '../../../api/client';
import { RemoveNamesTick } from './profile/RemoveNamesTick';

export type DeleteProfileDialogProps = {
  page: VoiceProfilePage;
  onDone: (page: VoiceProfilePage) => void;
  onClose: () => void;
};

const OFF = 'Voice profiles were turned off on this server.';
const FAILED = "Couldn't delete your voice profile. Try again.";

function phonesLabel(count: number) {
  return count === 1 ? 'your phone' : `your ${count} phones`;
}

// W6: asks before the profile goes. The phones counted are the ones the server says hold a copy.
export function DeleteProfileDialog({ page, onDone, onClose }: DeleteProfileDialogProps) {
  const [removeNames, setRemoveNames] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const named = page.shared?.named ?? null;
  const phones = page.places.filter((place) => place.kind === 'phone' && place.holdsCopy).length;

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      onDone(await deleteVoiceProfile(named !== null && removeNames));
    } catch (e) {
      setError(e instanceof ApiError && e.message === 'voice_profiles_off' ? OFF : FAILED);
      setBusy(false);
    }
  };

  return (
    <Dialog
      title="Delete your voice profile?"
      titleIcon={<TrashIcon className="size-4.5 text-danger" />}
      role="alertdialog"
      onClose={onClose}
    >
      <div data-testid="delete-profile-dialog" className="grid gap-3">
        <p className="text-meta text-ink-muted">
          {phones === 0
            ? 'Deletes it from the server now. '
            : `Deletes it from the server now and from ${phonesLabel(phones)} at their next sync. `}
          Names already in transcripts stay.
        </p>
        <p className="text-meta text-ink-muted">
          ScribeWorks stops labelling you in new recordings. The record that you agreed is kept,
          without the voice print. You can make a new profile any time.
        </p>
        {named && <RemoveNamesTick named={named} ticked={removeNames} onChange={setRemoveNames} />}
        {error !== null && (
          <p role="alert" className="text-meta text-danger">
            {error}
          </p>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-ghost" data-autofocus onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="btn-signal bg-danger text-panel hover:bg-danger/85"
            disabled={busy}
            onClick={() => void confirm()}
          >
            Delete my voice profile
          </button>
        </div>
      </div>
    </Dialog>
  );
}
