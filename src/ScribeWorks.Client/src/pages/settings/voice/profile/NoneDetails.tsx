import type { ReactNode } from 'react';
import { LockIcon, MicIcon, PersonIcon } from '../../../../components/icons';

function Point({ icon, title, children }: { icon: ReactNode; title: string; children: string }) {
  return (
    <li className="grid grid-cols-[auto_1fr] content-start items-start gap-x-2.5 gap-y-0.5 rounded-panel border border-edge bg-ground px-3 py-2.5 text-meta text-ink-muted">
      <span className="row-span-2 mt-px text-ink-muted">{icon}</span>
      <b className="text-ink">{title}</b>
      <span>{children}</span>
    </li>
  );
}

// W1: what making a profile means, before anything is made.
export function NoneDetails({ onCreate }: { onCreate: () => void }) {
  return (
    <>
      <p className="max-w-[760px] text-meta text-ink-muted">
        Make a voice profile once, and ScribeWorks labels you as You in your own recordings: on this
        server after it finds the speakers, and on your phones before they upload.
      </p>
      <ul className="grid gap-3 sm:grid-cols-3">
        <Point icon={<MicIcon className="size-4" />} title="Read three short passages">
          About 30 seconds of speech. You need a microphone and a quiet room.
        </Point>
        <Point icon={<LockIcon className="size-4" />} title="A voice print, not a recording">
          The sample audio is deleted as soon as the print is made.
        </Point>
        <Point icon={<PersonIcon className="size-4" />} title="Only you, only your recordings">
          Never used to sign you in, or to recognise you in other people's recordings.
        </Point>
      </ul>
      <div>
        <button
          type="button"
          className="btn-signal inline-flex items-center gap-2"
          onClick={onCreate}
        >
          <MicIcon className="size-4" />
          Create my voice profile
        </button>
      </div>
    </>
  );
}
