import { useState } from 'react';
import { InviteDialog } from './InviteDialog';

// Mounts the dialog behind an opener button, so a spec can check focus going in and back.
export function InviteDialogStory() {
  const [open, setOpen] = useState(false);
  const [created, setCreated] = useState(0);
  return (
    <div className="p-6">
      <button type="button" onClick={() => setOpen(true)}>
        Invite people
      </button>
      <p data-testid="created">{created}</p>
      <InviteDialog
        open={open}
        onClose={() => setOpen(false)}
        onCreated={() => setCreated((n) => n + 1)}
      />
    </div>
  );
}
