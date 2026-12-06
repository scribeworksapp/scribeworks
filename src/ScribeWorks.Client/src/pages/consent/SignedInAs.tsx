import type { ConsentPerson } from '../../api/consentTypes';

// "Signed in as" with the way out: Switch account signs out and comes back to this request.
export function SignedInAs({
  person,
  switching,
  onSwitch,
}: {
  person: ConsentPerson;
  switching: boolean;
  onSwitch: () => void;
}) {
  return (
    <div className="flex items-center gap-3 rounded-xl border border-edge bg-ground px-4 py-3 text-left text-[14px]">
      {person.photoUrl ? (
        <img src={person.photoUrl} alt="" className="h-9 w-9 shrink-0 rounded-full" />
      ) : (
        <span
          aria-hidden="true"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-signal-soft font-semibold text-signal-text"
        >
          {person.name.trim().charAt(0).toUpperCase()}
        </span>
      )}
      <div className="grid min-w-0 gap-0.5 text-ink-muted">
        <p className="break-words">
          Signed in as <b className="text-ink">{person.name}</b> · {person.email}
        </p>
        <button
          type="button"
          disabled={switching}
          onClick={onSwitch}
          className="justify-self-start font-semibold text-signal-text"
        >
          Not you? Switch account
        </button>
      </div>
    </div>
  );
}
