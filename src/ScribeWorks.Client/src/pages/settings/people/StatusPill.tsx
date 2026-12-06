const PILL = 'inline-block rounded-full border px-2.5 py-0.5 text-xs font-bold whitespace-nowrap';
const tone = {
  active: `${PILL} border-transparent bg-ok-soft text-ok`,
  waiting: `${PILL} border-transparent bg-wait-soft text-wait`,
  invited: `${PILL} border-transparent bg-info-soft text-info`,
  disabled: `${PILL} border-edge-strong text-ink-muted`,
} as const;

const word = { active: 'Active', waiting: 'Waiting', disabled: 'Disabled' } as const;

// Status in words; the shape of the pill differs too, so colour is never the only cue.
export function StatusPill({
  status,
  expiresLabel,
}: {
  status: keyof typeof word | 'invited';
  expiresLabel?: string;
}) {
  const text = status === 'invited' ? `Invited · until ${expiresLabel}` : word[status];
  return <span className={tone[status]}>{text}</span>;
}
