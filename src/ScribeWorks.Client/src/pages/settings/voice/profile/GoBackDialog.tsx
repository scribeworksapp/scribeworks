import { useState } from 'react';
import { ownOnly } from '../../../../api/voiceProfile';
import { ApiError } from '../../../../api/client';
import type { SharedNamedView, VoiceProfilePage } from '../../../../api/voiceProfileTypes';
import { Dialog } from '../../../../components/Dialog';
import { RemoveNamesTick } from './RemoveNamesTick';

export type GoBackDialogProps = {
  named: SharedNamedView | null;
  // The page the server answers with once the person is back on My recordings only.
  onDone: (page: VoiceProfilePage) => void;
  onClose: () => void;
};

const OFF = 'Voice profiles were turned off on this server.';
const FAILED = "Couldn't go back to your recordings only. Try again.";

// W8: asks before the person goes back to My recordings only. The tick is off to begin with and is there only when
// the server says they have been named.
export function GoBackDialog({ named, onDone, onClose }: GoBackDialogProps) {
  const [removeNames, setRemoveNames] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setError(null);
    try {
      onDone(await ownOnly(named !== null && removeNames));
    } catch (e) {
      setError(e instanceof ApiError && e.message === 'voice_profiles_off' ? OFF : FAILED);
      setBusy(false);
    }
  };

  return (
    <Dialog title="Go back to your recordings only?" role="alertdialog" onClose={onClose}>
      <div data-testid="go-back-dialog" className="grid gap-3">
        <p className="text-meta text-ink-muted">
          From now on you're not named in your colleagues' recordings. Your voice profile stays and
          still names you in your own.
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
            className="btn-signal"
            disabled={busy}
            onClick={() => void confirm()}
          >
            My recordings only
          </button>
        </div>
      </div>
    </Dialog>
  );
}
