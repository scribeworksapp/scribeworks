import { useState } from 'react';
import { summaryApi } from '../../api/summary';
import type { SummaryCard } from '../../api/summaryTypes';
import { FileIcon, PencilIcon } from '../../components/icons';

type Props = {
  recordingId: string;
  suggestion: string;
  onUse: (title: string) => Promise<void>;
  onEdit: (title: string) => void;
  onCard: (card: SummaryCard) => void;
};

// The summary's suggested title, under the recording's title. Nothing is renamed without a click.
export function SuggestedTitle({ recordingId, suggestion, onUse, onEdit, onCard }: Props) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function run(work: () => Promise<void>, failure: string) {
    setBusy(true);
    setError(null);
    try {
      await work();
    } catch (e) {
      setError(e instanceof Error ? e.message : failure);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      aria-label="Suggested title"
      className="grid gap-1 rounded-panel border border-signal/30 bg-signal-soft px-3 py-2"
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <div className="flex min-w-0 flex-1 items-center gap-2 text-meta">
          <FileIcon size={16} />
          <span className="text-ink-muted">Suggested title from the summary</span>
          <strong className="text-ink">{suggestion}</strong>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="btn-signal"
            disabled={busy}
            onClick={() => void run(() => onUse(suggestion), 'Rename failed')}
          >
            Use this title
          </button>
          <button
            type="button"
            className="btn-ghost"
            disabled={busy}
            onClick={() => onEdit(suggestion)}
          >
            <PencilIcon size={14} />
            <span className="ml-1.5">Edit first</span>
          </button>
          <button
            type="button"
            className="px-2 py-1.5 text-meta font-bold text-ink"
            disabled={busy}
            onClick={() =>
              void run(
                async () => onCard(await summaryApi.dismissTitleSuggestion(recordingId)),
                'Could not hide the suggestion',
              )
            }
          >
            Not now
          </button>
        </div>
      </div>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
