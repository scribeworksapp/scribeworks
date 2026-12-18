import { useState } from 'react';
import { ApiError } from '../../api/client';
import type { TagInput } from '../../api/tagsTypes';
import { TagDialog } from './TagDialog';

type Props = {
  mode?: 'add' | 'edit';
  initial?: TagInput;
  note?: string;
  // The save is refused with this (a field makes it a 400 about that field).
  refuse?: { message: string; field?: string };
};

const blank: TagInput = { name: '', description: '', colour: '#6b6560' };

// Mounts a button that opens a TagDialog, and shows what was saved, for the component test.
export function TagDialogStory({ mode = 'add', initial = blank, note, refuse }: Props) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState<TagInput[]>([]);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        Open
      </button>
      <output data-testid="saved">{JSON.stringify(saved)}</output>
      {open && (
        <TagDialog
          mode={mode}
          initial={initial}
          note={note}
          onClose={() => setOpen(false)}
          onSave={async (input) => {
            if (refuse) throw new ApiError(refuse.message, 400, refuse.field);
            setSaved((all) => [...all, input]);
            setOpen(false);
          }}
        />
      )}
    </div>
  );
}
