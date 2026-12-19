import { LAW_PAGE, LawLink } from '../LawLink';

// The operator checklist as checkboxes, in the server's words. The label that names the law page links to it.
export function ChecklistTicks({
  labels,
  ticks,
  lawUrl,
  onChange,
  disabled = false,
}: {
  labels: string[];
  ticks: boolean[];
  lawUrl: string;
  onChange?: (index: number, ticked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="grid gap-2">
      {labels.map((label, index) => {
        const [before, after] = label.split(LAW_PAGE);
        return (
          <label key={label} className="flex items-start gap-2 text-meta text-ink-dim">
            <input
              type="checkbox"
              className="brand-checkbox"
              checked={ticks[index] ?? false}
              disabled={disabled}
              onChange={(event) => onChange?.(index, event.target.checked)}
            />
            <span>
              {before}
              {after !== undefined && (
                <>
                  <LawLink href={lawUrl} />
                  {after}
                </>
              )}
            </span>
          </label>
        );
      })}
    </div>
  );
}
