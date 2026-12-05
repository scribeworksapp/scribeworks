type Props = { title: string; error: string | null; onConfirm: () => void; onCancel: () => void };

export function DeleteDialog({ title, error, onConfirm, onCancel }: Props) {
  return (
    <div
      role="alertdialog"
      aria-label="Delete recording"
      className="panel mt-3 grid gap-3 border-danger p-4"
    >
      <p className="text-ink">Delete “{title}” from the server?</p>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onConfirm}
          className="rounded-lg bg-danger px-3 py-1.5 text-sm font-semibold text-white"
        >
          Delete
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-edge px-3 py-1.5 text-sm text-ink"
        >
          Cancel
        </button>
      </div>
    </div>
  );
}
