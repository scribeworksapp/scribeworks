import { useState } from 'react';
import { Dialog } from '../../../../components/Dialog';
import { AlertIcon } from '../../../../components/icons';
import { ChecklistTicks } from './ChecklistTicks';

// W8d (D45): a new retention-policy link makes everyone sign again, so the admin confirms and ticks the checklist again.
export function PolicyChangeDialog({
  count,
  labels,
  lawUrl,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  count: number | null;
  labels: string[];
  lawUrl: string;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [ticks, setTicks] = useState(() => labels.map(() => false));
  const all = ticks.every(Boolean);
  return (
    <Dialog
      title="Change the retention policy link?"
      titleIcon={<AlertIcon className="size-4.5 text-wait" />}
      role="alertdialog"
      onClose={onClose}
    >
      <p className="text-meta text-ink-muted">
        {count === null ? 'Everyone' : `All ${count} ${count === 1 ? 'person' : 'people'}`} with a
        voice profile must sign the consent again and make their profile again. Until they do,
        nobody is matched and phones remove their copies at their next sync.
      </p>
      <div className="grid gap-2">
        <span className="text-[11px] font-bold tracking-wider text-ink-faint uppercase">
          Tick again for the new link
        </span>
        <ChecklistTicks
          labels={labels}
          lawUrl={lawUrl}
          ticks={ticks}
          onChange={(index, ticked) =>
            setTicks((current) => current.map((value, i) => (i === index ? ticked : value)))
          }
        />
      </div>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      <div className="flex justify-end gap-2">
        <button type="button" className="btn-ghost" onClick={onClose}>
          Cancel
        </button>
        <button type="button" className="btn-signal" disabled={!all || busy} onClick={onConfirm}>
          Change the link
        </button>
      </div>
    </Dialog>
  );
}
