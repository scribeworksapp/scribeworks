import { Dialog } from '../../../components/Dialog';

type Props = {
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

// Turning cloud speech models on asks first, because the audio leaves the server. While the server saves, the dialog
// stays, so a refusal is always seen.
export function AllowCloudDialog({ busy, error, onConfirm, onCancel }: Props) {
  return (
    <Dialog
      title="Allow cloud speech models?"
      role="alertdialog"
      onClose={() => {
        if (!busy) onCancel();
      }}
    >
      <p className="text-ink">
        People who pick one send their meeting audio to that provider, which may keep it. Each
        person is asked once before their first recording goes there.
      </p>
      <p className="text-ink">
        Chat models for summaries are set separately in Settings › AI. Turning this on doesn't
        change them.
      </p>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button
          type="button"
          data-autofocus
          disabled={busy}
          className="btn-ghost"
          onClick={onCancel}
        >
          Cancel
        </button>
        <button type="button" disabled={busy} onClick={onConfirm} className="btn-signal">
          {busy ? 'Allowing…' : 'Allow'}
        </button>
      </div>
    </Dialog>
  );
}
