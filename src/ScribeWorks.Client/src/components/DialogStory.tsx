import { useState } from 'react';
import { Dialog } from './Dialog';

// Mounts a button that opens a Dialog with two buttons, for the component test.
export function DialogStory() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      {open && (
        <Dialog title="Rename" onClose={() => setOpen(false)}>
          <input aria-label="Name" />
          <button type="button">Save</button>
        </Dialog>
      )}
    </div>
  );
}
