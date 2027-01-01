type Props = {
  // When the saved settings were saved, that they never were, that something typed isn't saved, or that it is
  // being saved. A change is read out.
  text: string;
  // A refused save that names no field on the page.
  error: string | null;
  disabled: boolean;
};

export function SaveRow({ text, error, disabled }: Props) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-meta">
      <p role="status" className="text-ink-muted">
        {text}
      </p>
      <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-3">
        {error && (
          <p role="alert" className="min-w-0 break-words text-danger">
            {error}
          </p>
        )}
        <button type="submit" className="btn-signal" disabled={disabled}>
          Save
        </button>
      </div>
    </div>
  );
}
