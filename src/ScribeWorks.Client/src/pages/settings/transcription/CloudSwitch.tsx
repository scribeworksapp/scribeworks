type Props = {
  allowed: boolean;
  note: string;
  busy: boolean;
  disabled: boolean;
  onToggle: () => void;
};

// The switch for hosted speech models. It only asks to change; the card decides when to write and shows the new state
// after the server has answered.
export function CloudSwitch({ allowed, note, busy, disabled, onToggle }: Props) {
  return (
    <div className="flex items-center justify-between gap-4">
      <div>
        <p id="cloud-speech-label" className="text-base font-bold text-ink">
          Allow cloud speech models
        </p>
        <p id="cloud-speech-note" className="text-meta text-ink-muted">
          {busy ? 'Saving…' : note}
        </p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={allowed}
        aria-labelledby="cloud-speech-label"
        aria-describedby="cloud-speech-note"
        aria-busy={busy}
        disabled={disabled}
        data-testid="cloud-speech-switch"
        onClick={onToggle}
        className={`relative h-6 w-11 shrink-0 rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal disabled:cursor-not-allowed disabled:opacity-45 ${
          allowed ? 'bg-ok' : 'bg-edge-strong'
        }`}
      >
        <span
          aria-hidden="true"
          className={`absolute top-0.5 size-5 rounded-full bg-panel transition-all ${
            allowed ? 'left-[22px]' : 'left-0.5'
          }`}
        />
      </button>
    </div>
  );
}
