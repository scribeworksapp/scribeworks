// A round avatar: the photo when there is one, else the first letter of the name. Decorative; the name sits beside it.
export function Avatar({ name, photoUrl }: { name: string; photoUrl?: string | null }) {
  if (photoUrl) {
    return (
      <img
        src={photoUrl}
        alt=""
        aria-hidden="true"
        data-testid="avatar"
        referrerPolicy="no-referrer"
        className="size-7 shrink-0 rounded-full border border-edge object-cover"
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      data-testid="avatar"
      className="grid size-7 shrink-0 place-items-center rounded-full border border-edge bg-ground text-xs font-semibold text-ink-muted"
    >
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}
