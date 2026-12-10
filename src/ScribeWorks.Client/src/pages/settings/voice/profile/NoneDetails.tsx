import type { ReactNode } from 'react';
import { LockIcon, MicIcon, PersonIcon } from '../../../../components/icons';

function Point({ icon, title, children }: { icon: ReactNode; title: string; children: string }) {
  return (
    <li className="grid grid-cols-[auto_1fr] gap-x-3">
      <span className="mt-0.5 text-ink-muted">{icon}</span>
      <div className="grid">
        <b className="text-ink">{title}</b>
        <span className="text-meta text-ink-muted">{children}</span>
      </div>
    </li>
  );
}

// W1: what making a profile means, before anything is made.
export function NoneDetails({ onCreate }: { onCreate: () => void }) {
  return (
    <>
      <ul className="grid gap-3">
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
        <button type="button" className="btn-signal" onClick={onCreate}>
          Create my voice profile
        </button>
      </div>
    </>
  );
}
