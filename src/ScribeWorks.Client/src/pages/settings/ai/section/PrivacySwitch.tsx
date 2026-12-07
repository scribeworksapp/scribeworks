export function PrivacySwitch({
  on,
  note,
  disabled,
  onChange,
}: {
  on: boolean;
  note: string;
  disabled: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <div className="flex items-start justify-between gap-4">
      <div>
        <p className="font-bold">Only use OpenRouter hosts that don&apos;t keep the text</p>
        <p className="text-meta text-ink-muted">{note}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-label="Only use OpenRouter hosts that don't keep the text"
        data-testid="ai-privacy-switch"
        disabled={disabled}
        className="btn-ghost"
        onClick={() => onChange(!on)}
      >
        {on ? 'On' : 'Off'}
      </button>
    </div>
  );
}
