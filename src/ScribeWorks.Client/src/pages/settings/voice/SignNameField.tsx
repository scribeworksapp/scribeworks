// "Type your full name to sign".
export function SignNameField({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (name: string) => void;
}) {
  return (
    <label className="grid gap-1.5 text-ink-muted">
      <span className="text-[11px] font-bold tracking-wider text-ink-faint uppercase">{label}</span>
      <input
        className="field"
        value={value}
        autoComplete="name"
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
