import { Dialog } from '../../../../components/Dialog';
import { profilesStay, signedKeep } from './sharedAdminErrors';

// W2c (D16): no voice print is deleted, so no typed word; the people who signed keep their choice.
export function TurnOffSharedDialog({
  profiles,
  signed,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  profiles: number;
  signed: number;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Dialog title="Turn off shared matching?" role="alertdialog" onClose={onClose}>
      <p className="text-meta text-ink-muted">
        From now on, nobody is named in a colleague's recording. {profilesStay(profiles)}
      </p>
      <p className="text-meta text-ink-muted">
        Names already in transcripts stay. {signedKeep(signed)}
      </p>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" data-autofocus className="btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn-signal bg-danger text-panel hover:bg-danger/85"
          disabled={busy}
          onClick={onConfirm}
        >
          Turn off
        </button>
      </div>
    </Dialog>
  );
}
