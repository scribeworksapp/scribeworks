import type { EventOption } from '../../api/webhooksTypes';

type Props = {
  events: EventOption[];
  selected: string[];
  error: string | null;
  onChange: (selected: string[]) => void;
};

// The event checkboxes of the webhook form. An event whose feature is off is disabled and says why; it keeps the tick it
// came with, and Select all leaves it alone.
export function EventsField({ events, selected, error, onChange }: Props) {
  const toggle = (type: string) =>
    onChange(selected.includes(type) ? selected.filter((t) => t !== type) : [...selected, type]);
  const selectAll = () =>
    onChange([...new Set([...selected, ...events.filter((e) => e.available).map((e) => e.type)])]);

  return (
    <fieldset className="grid gap-2" aria-describedby={error ? 'webhook-events-error' : undefined}>
      <legend className="sr-only">Events</legend>
      <div className="flex items-baseline gap-3">
        <span className="text-sm font-bold text-ink">Events</span>
        <span className="ml-auto text-sm text-ink-muted" data-testid="events-count">
          {selected.length} of {events.length}
        </span>
        <button type="button" className="text-sm font-bold text-ink underline" onClick={selectAll}>
          Select all
        </button>
      </div>
      <div className="overflow-hidden rounded-panel border border-edge">
        {events.map((event) => (
          <label
            key={event.type}
            data-testid="event-option"
            className={`flex items-start gap-3 border-t border-edge px-3 py-2.5 first:border-t-0 ${event.available ? 'cursor-pointer' : 'text-ink-muted'}`}
          >
            <input
              type="checkbox"
              className="mt-1 size-4 accent-ink"
              checked={selected.includes(event.type)}
              disabled={!event.available}
              onChange={() => toggle(event.type)}
            />
            <span className="grid flex-1 gap-0.5">
              <span className="flex items-center gap-2">
                <code className="font-mono text-sm font-bold">{event.type}</code>
                {!event.available && event.offLabel && (
                  <span className="ml-auto rounded-full border border-edge-strong px-2 py-0.5 text-xs font-bold">
                    {event.offLabel}
                  </span>
                )}
              </span>
              <span className="text-meta text-ink-muted">{event.description}</span>
              {!event.available && event.offHint && (
                <span className="text-meta text-ink-muted">{event.offHint}</span>
              )}
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p id="webhook-events-error" role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}
