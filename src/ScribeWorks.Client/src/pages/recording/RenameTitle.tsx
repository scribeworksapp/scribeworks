import { useState } from 'react';
import { PencilIcon } from '../../components/icons';

type Props = { title: string; onSave: (title: string) => Promise<void> };

// The title with an inline edit. A failed save keeps the old title and says so.
export function RenameTitle({ title, onSave }: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (draft === null) return;
    try {
      await onSave(draft.trim());
      setDraft(null);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Rename failed');
    }
  }

  if (draft === null) {
    return (
      <div className="flex items-center gap-2">
        <h1 className="page-title">{title}</h1>
        <button
          type="button"
          aria-label="Rename"
          onClick={() => setDraft(title)}
          className="text-ink-muted"
        >
          <PencilIcon size={16} />
        </button>
      </div>
    );
  }
  return (
    <form
      className="grid gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="flex items-center gap-2">
        <input
          aria-label="Title"
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          className="rounded-lg border border-edge-strong bg-panel px-3 py-1.5 text-xl font-bold text-ink"
        />
        <button
          type="submit"
          className="rounded-lg bg-signal px-3 py-1.5 text-sm font-semibold text-signal-ink"
        >
          Save
        </button>
        <button
          type="button"
          onClick={() => {
            setDraft(null);
            setError(null);
          }}
          className="rounded-lg border border-edge px-3 py-1.5 text-sm text-ink"
        >
          Cancel
        </button>
      </div>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
    </form>
  );
}
