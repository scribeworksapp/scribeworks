// The operator checklist as checkboxes, in the server's words.
export function ChecklistTicks({
  labels,
  ticks,
  onChange,
  disabled = false,
}: {
  labels: string[];
  ticks: boolean[];
  onChange?: (index: number, ticked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-2">
      {labels.map((label, index) => (
        <label key={label} className="flex items-start gap-2 text-ink">
          <input
            type="checkbox"
            className="mt-1 accent-ink"
            checked={ticks[index] ?? false}
            disabled={disabled}
            onChange={(event) => onChange?.(index, event.target.checked)}
          />
          <span>{label}</span>
        </label>
      ))}
    </div>
  );
}
