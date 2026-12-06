import { LockIcon } from './icons';

// Marks a recording that was started from the phone's lock screen (tile, control, Siri or Action button).
export function LockScreenTag() {
  return (
    <span
      data-testid="lock-screen-tag"
      className="inline-flex items-center gap-1 rounded-full border border-edge px-2 py-px text-[11.5px] font-semibold whitespace-nowrap text-ink-muted"
    >
      <LockIcon size={11} />
      Lock screen
    </span>
  );
}
