import type { SpeakerName, SpeakerRow } from '../../../api/recordingsTypes';

// Names you have used on your other recordings, most used first. A name that is already a speaker here offers a merge instead.
export function NameSuggestions({
  names,
  rows,
  speakerId,
  onPick,
  onMerge,
}: {
  names: SpeakerName[];
  rows: SpeakerRow[];
  speakerId: string;
  onPick: (name: string) => void;
  onMerge: () => void;
}) {
  if (names.length === 0) return null;
  return (
    <div>
      <p className="text-xs font-bold tracking-widest text-ink-muted uppercase">
        Names you’ve used
      </p>
      <ul className="mt-2 grid gap-1">
        {names.map((suggestion) => {
          const existing = rows.find(
            (row) =>
              row.id !== speakerId &&
              row.name !== null &&
              row.name.toLowerCase() === suggestion.name.toLowerCase(),
          );
          return (
            <li key={suggestion.name} className="flex items-center justify-between gap-2">
              <button
                type="button"
                className="flex-1 rounded-lg px-2 py-1.5 text-left hover:bg-edge/40"
                onClick={() => onPick(suggestion.name)}
              >
                <span className="block font-semibold text-ink">{suggestion.name}</span>
                <span className="block text-meta text-ink-muted">
                  {existing ? `Already Speaker ${existing.number} here` : suggestion.usedLabel}
                </span>
              </button>
              {existing && (
                <button
                  type="button"
                  className="text-meta font-semibold text-danger underline"
                  onClick={onMerge}
                >
                  Merge instead
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
