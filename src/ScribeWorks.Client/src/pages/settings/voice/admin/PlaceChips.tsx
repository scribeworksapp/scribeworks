// The places as chips that can be removed, with the box to add one. Enter adds; a repeat (any case) is ignored; the last
// chip has no remove button. The parent decides what adding and removing do.
export function PlaceChips({
  places,
  text,
  onText,
  disabled,
  onAdd,
  onRemove,
}: {
  places: string[];
  text: string;
  onText: (text: string) => void;
  disabled: boolean;
  onAdd: (place: string) => void;
  onRemove: (place: string) => void;
}) {
  const only = places.length === 1;
  const submit = () => {
    const place = text.trim();
    if (!place) return;
    if (places.some((p) => p.toLowerCase() === place.toLowerCase())) {
      onText('');
      return;
    }
    onAdd(place);
  };
  return (
    <div className="field flex flex-wrap items-center gap-1.5 py-1.5 focus-within:ring-1 focus-within:ring-signal">
      {places.map((place) => (
        <span
          key={place}
          className="inline-flex items-center gap-1.5 rounded-full border border-edge bg-ground px-2.5 py-0.5 text-meta text-ink"
        >
          <span>{place}</span>
          {!only && (
            <button
              type="button"
              aria-label={`Remove ${place}`}
              className="text-ink-muted hover:text-ink focus-visible:outline-2 focus-visible:outline-signal"
              disabled={disabled}
              onClick={() => onRemove(place)}
            >
              ×
            </button>
          )}
        </span>
      ))}
      <input
        id="shared-add-place"
        aria-label="Add a place"
        className="min-w-[8rem] flex-1 bg-transparent py-1 text-meta text-ink outline-none placeholder:text-ink-faint"
        placeholder="Add a place…"
        maxLength={60}
        value={text}
        disabled={disabled}
        onChange={(event) => onText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            submit();
          }
        }}
      />
    </div>
  );
}
