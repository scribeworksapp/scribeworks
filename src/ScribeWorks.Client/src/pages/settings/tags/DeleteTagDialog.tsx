import { useState } from 'react';
import type { TagRow } from '../../../api/tagsTypes';
import { Dialog } from '../../../components/Dialog';

function sentence(recordings: number): string {
  if (recordings === 0) return 'No recordings have it. New summaries stop using it.';
  const which =
    recordings === 1 ? 'the 1 recording that has it' : `the ${recordings} recordings that have it`;
  return `It comes off ${which}, and new summaries stop using it. The recordings and their summaries stay as they are.`;
}

// Asks before a tag goes (W3). `onConfirm` does the delete and shows any failure itself.
export function DeleteTagDialog({
  tag,
  onConfirm,
  onClose,
}: {
  tag: TagRow;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={`Delete ${tag.name}?`} role="alertdialog" onClose={onClose}>
      <p className="text-meta text-ink">{sentence(tag.recordings)}</p>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" data-autofocus onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn-ghost border-danger font-bold text-danger"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void onConfirm().finally(() => setBusy(false));
          }}
        >
          Delete tag
        </button>
      </div>
    </Dialog>
  );
}
