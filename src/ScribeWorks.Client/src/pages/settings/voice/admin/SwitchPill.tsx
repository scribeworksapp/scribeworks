// The switch's state in words: On in green, Off outlined.
export function SwitchPill({ on }: { on: boolean }) {
  return (
    <span
      data-testid="switch-pill"
      className={`mr-1.5 inline-block rounded-full border px-2 py-px text-xs font-semibold ${
        on ? 'border-transparent bg-ok-soft text-ok' : 'border-edge-strong text-ink-muted'
      }`}
    >
      {on ? 'On' : 'Off'}
    </span>
  );
}
