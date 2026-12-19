// The foot of a consent dialog: an optional note on the left, then "Not now" and the sign button.
export function ConsentActions({
  note,
  agreeLabel,
  disabled,
  onClose,
}: {
  note?: string;
  agreeLabel: string;
  disabled: boolean;
  onClose: () => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-end gap-2 sm:flex-nowrap">
      {note && (
        <span className="basis-full text-xs text-ink-muted sm:flex-1 sm:basis-0">{note}</span>
      )}
      <button type="button" className="btn-ghost shrink-0" onClick={onClose}>
        Not now
      </button>
      <button type="submit" className="btn-signal shrink-0" disabled={disabled}>
        {agreeLabel}
      </button>
    </div>
  );
}
