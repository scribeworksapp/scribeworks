import { Dialog } from '../../../../components/Dialog';
import { signedAlready } from './sharedAdminErrors';

// W2b (D15): a new place applies to people who sign from now on; the ones who already signed are not asked again.
export function AddPlaceDialog({
  place,
  signed,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  place: string;
  signed: number;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const already = signedAlready(signed);
  return (
    <Dialog title={`Add ${place} to the list?`} role="alertdialog" onClose={onClose}>
      <p className="text-meta text-ink-muted">
        People who sign from now on confirm the new list.
        {already && ` ${already} even if they live in ${place}.`}
      </p>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          data-autofocus
          className="btn-signal"
          disabled={busy}
          onClick={onConfirm}
        >
          Add {place}
        </button>
      </div>
    </Dialog>
  );
}
