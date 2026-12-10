import { useState } from 'react';
import { Dialog } from '../../../../components/Dialog';
import { ChecklistTicks } from './ChecklistTicks';

// W8d (D45): a new retention-policy link makes everyone sign again, so the admin confirms and ticks the checklist again.
export function PolicyChangeDialog({
  count,
  labels,
  busy,
  error,
  onConfirm,
  onClose,
}: {
  count: number | null;
  labels: string[];
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onClose: () => void;
}) {
  const [ticks, setTicks] = useState(() => labels.map(() => false));
  const all = ticks.every(Boolean);
  return (
    <Dialog title="Change the retention policy link?" role="alertdialog" onClose={onClose}>
      <p className="text-ink-muted">
        {count === null ? 'Everyone' : `All ${count} ${count === 1 ? 'person' : 'people'}`} with a
        voice profile must sign the consent again and make their profile again. Until they do,
        nobody is matched and phones remove their copies at their next sync.
      </p>
      <div className="grid gap-2">
        <span className="text-meta font-bold text-ink">Tick again for the new link</span>
        <ChecklistTicks
          labels={labels}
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
      <div className="flex gap-2">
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
