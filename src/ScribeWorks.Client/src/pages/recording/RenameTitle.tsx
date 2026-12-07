import { useState } from 'react';
import { PencilIcon } from '../../components/icons';

type Props = {
  title: string;
  onSave: (title: string) => Promise<void>;
  // Opens the editor straight away holding this text (the suggested title's Edit first).
  initialDraft?: string;
  // Told when the pencil opens the editor.
  onOpen?: () => void;
  // Told when the editor closes, saved or cancelled.
  onClose?: () => void;
};

// The title with an inline edit. A failed save keeps the old title and says so. Until the person types, the box
// follows the title (a rename made elsewhere shows up) and Save is a Cancel, so it can't undo that rename.
export function RenameTitle({ title, onSave, initialDraft, onOpen, onClose }: Props) {
  const [editing, setEditing] = useState(initialDraft !== undefined);
  // null until the person types.
  const [draft, setDraft] = useState<string | null>(initialDraft ?? null);
  const [error, setError] = useState<string | null>(null);

  function close() {
    setEditing(false);
    setDraft(null);
    setError(null);
    onClose?.();
  }

  async function save() {
    if (draft === null) {
      close();
      return;
    }
    try {
      await onSave(draft.trim());
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Rename failed');
    }
  }

  if (!editing) {
    return (
      <div className="flex items-center gap-2">
        <h1 className="page-title">{title}</h1>
        <button
          type="button"
          aria-label="Rename"
          onClick={() => {
            setEditing(true);
            onOpen?.();
          }}
          className="text-ink-muted"
        >
          <PencilIcon size={16} />
        </button>
      </div>
    );
  }
  return (
    <form
      className="grid w-full gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        void save();
      }}
    >
      <div className="flex w-full items-center gap-2">
        <input
          aria-label="Title"
          autoFocus
          value={draft ?? title}
          onChange={(e) => setDraft(e.target.value)}
          className="min-w-0 flex-1 rounded-lg border border-signal bg-panel px-3 py-1.5 text-xl font-bold text-ink"
        />
        <button
          type="submit"
          className="rounded-lg bg-signal px-3 py-1.5 text-sm font-semibold text-signal-ink"
        >
          Save
        </button>
        <button
          type="button"
          onClick={close}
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
