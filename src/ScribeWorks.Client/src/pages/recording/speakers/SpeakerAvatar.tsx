import type { SpeakerRow } from '../../../api/recordingsTypes';

export type AvatarSize = 'sm' | 'md' | 'lg';

// Written out in full so Tailwind finds each class. Index 0 is grey: the seventh speaker on.
const tints = [
  'bg-speaker-0 text-speaker-0-ink ring-speaker-0-ink',
  'bg-speaker-1 text-speaker-1-ink ring-speaker-1-ink',
  'bg-speaker-2 text-speaker-2-ink ring-speaker-2-ink',
  'bg-speaker-3 text-speaker-3-ink ring-speaker-3-ink',
  'bg-speaker-4 text-speaker-4-ink ring-speaker-4-ink',
  'bg-speaker-5 text-speaker-5-ink ring-speaker-5-ink',
  'bg-speaker-6 text-speaker-6-ink ring-speaker-6-ink',
];

const sizes: Record<AvatarSize, string> = {
  sm: 'h-[18px] w-[18px] text-[8.5px]',
  md: 'h-6 w-6 text-[10px]',
  lg: 'h-8 w-8 text-xs',
};

// Initials on the speaker's tint; from the seventh speaker on, the number on grey (named or not). Colour is never the only cue: the name is the accessible name.
export function SpeakerAvatar({ row, size }: { row: SpeakerRow; size: AvatarSize }) {
  const tint = tints[row.tint] ?? tints[0];
  return (
    <span
      role="img"
      aria-label={row.label}
      data-tint={row.tint}
      className={`inline-grid flex-none place-items-center rounded-full font-bold tracking-tight ring-[1.5px] ring-inset ${tint} ${sizes[size]}`}
    >
      <span aria-hidden="true">{row.tint === 0 ? row.number : row.initials}</span>
    </span>
  );
}
