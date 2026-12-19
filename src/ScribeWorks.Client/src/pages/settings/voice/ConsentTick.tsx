import type { ReactNode } from 'react';

export function ConsentTick({
  label,
  checked,
  onChange,
  help,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  help?: ReactNode;
}) {
  return (
    <div className="grid gap-1">
      <label className="flex items-start gap-2 text-meta text-ink-dim">
        <input
          type="checkbox"
          className="brand-checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
        />
        <span>{label}</span>
      </label>
      {help && <p className="pl-6 text-meta text-ink-muted">{help}</p>}
    </div>
  );
}
