export function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="grid size-7 shrink-0 place-items-center rounded-full border border-edge bg-ground text-xs font-semibold text-ink-muted"
    >
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
