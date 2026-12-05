import { useRef, useState } from 'react';
import { ShareIcon } from '../../components/icons';
import { ShareDialog } from './share/ShareDialog';

// The owner's Share button on the recording page. It opens the Share dialog (W10) and takes focus back on close.
export function ShareButton({ recordingId, title }: { recordingId: string; title?: string }) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={button}
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-edge px-3 py-1.5 text-sm text-ink"
      >
        <ShareIcon className="size-4" />
        Share
      </button>
      {open && (
        <ShareDialog
          recordingId={recordingId}
          title={title}
          onClose={() => {
            setOpen(false);
            button.current?.focus();
          }}
        />
      )}
    </>
  );
}
