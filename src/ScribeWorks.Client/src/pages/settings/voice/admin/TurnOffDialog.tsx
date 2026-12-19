import { useState } from 'react';
import { Dialog } from '../../../../components/Dialog';
import { TrashIcon } from '../../../../components/icons';

// W9: turning voice profiles off deletes every voice print, so it asks for DELETE, typed.
export function TurnOffDialog({
  count,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  count: number | null;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [typed, setTyped] = useState('');
  return (
    <Dialog
      title="Turn off and delete all voice prints?"
      titleIcon={<TrashIcon className="size-4.5 text-danger" />}
      role="alertdialog"
      onClose={onClose}
    >
      <p className="text-meta text-ink-muted">
        Deletes{' '}
        {count === null
          ? 'all voice prints'
          : `all ${count} voice ${count === 1 ? 'print' : 'prints'}`}{' '}
        from the server now, and from phones at their next sync. Nobody can make or use a voice
        profile until voice profiles are turned on again. Names already in transcripts stay. This
        can't be undone.
      </p>
      <p className="text-meta text-ink-muted">
        Each person is told their profile was deleted. Consent records are kept, without voice
        prints.
      </p>
      <label className="grid gap-1.5">
        <span className="text-[11px] font-bold tracking-wider text-ink-faint uppercase">
          Type DELETE to confirm
        </span>
        <input
          data-autofocus
          className="field border-danger font-mono"
          value={typed}
          autoComplete="off"
          onChange={(event) => setTyped(event.target.value)}
        />
      </label>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button
          type="button"
          className="btn-signal bg-danger text-panel hover:bg-danger/85"
          disabled={typed !== 'DELETE' || busy}
          onClick={onConfirm}
        >
          Turn off and delete all voice prints
        </button>
      </div>
    </Dialog>
  );
}
