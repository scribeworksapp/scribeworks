import { Dialog } from '../../../components/Dialog';

type Props = {
  name: string;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

// W7: removing a model asks first. The server doesn't know who picked a model on their phone, so there is no count.
export function RemoveModelDialog({ name, busy, error, onConfirm, onCancel }: Props) {
  return (
    <Dialog title={`Remove ${name}?`} role="alertdialog" onClose={onCancel}>
      <p className="text-ink">
        It is deleted from every place this server keeps it. People who picked it get the default
        from their next recording.
      </p>
      <p className="text-ink">Transcripts it already made stay as they are.</p>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" data-autofocus className="btn-ghost" onClick={onCancel}>
          Keep it
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onConfirm}
          className="rounded-panel bg-danger px-4 py-2 text-meta font-medium text-white disabled:cursor-not-allowed disabled:opacity-45"
        >
          {busy ? 'Removing…' : 'Remove'}
        </button>
      </div>
    </Dialog>
  );
}
