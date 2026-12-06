import { useState } from 'react';
import { Dialog } from '../../../components/Dialog';
import type { TermRow } from '../../../api/vocabularyTypes';

// Asks before a word goes. `onConfirm` does the delete and shows any failure itself.
export function DeleteTermDialog({
  term,
  onConfirm,
  onClose,
}: {
  term: TermRow;
  onConfirm: () => Promise<void>;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Dialog title={`Delete ${term.writeAs}?`} role="alertdialog" onClose={onClose}>
      <p className="text-meta text-ink-muted">
        New clean-ups stop using it. Text already cleaned up keeps what it has.
      </p>
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" data-autofocus onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn-signal"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            void onConfirm().finally(() => setBusy(false));
          }}
        >
          Delete word
        </button>
      </div>
    </Dialog>
  );
}
