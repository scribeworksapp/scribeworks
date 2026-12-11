import { useState } from 'react';
import { LockIcon } from './icons/LockIcon';
import { Dialog } from './Dialog';

export function DialogIconStory() {
  const [open, setOpen] = useState(true);
  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
    );
  }
  return (
    <Dialog
      title="Create your voice profile"
      titleIcon={<LockIcon size={20} className="shrink-0 text-ink" />}
      onClose={() => setOpen(false)}
    >
      <p className="text-meta text-ink-muted">Consent body</p>
    </Dialog>
  );
}
