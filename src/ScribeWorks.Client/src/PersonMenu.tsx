import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMe, useSignOut } from './SignInGate';

// The top bar's person slot: name and photo, and a menu with Sign out.
export function PersonMenu() {
  const me = useMe();
  const signOut = useSignOut();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);

  const onSignOut = async () => {
    await signOut();
    navigate('/sign-in');
  };

  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex items-center gap-2 rounded-lg px-2 py-1 text-[14px] font-semibold text-ink-muted hover:text-ink"
      >
        {me?.photoUrl ? (
          <img
            src={me.photoUrl}
            alt=""
            className="h-7 w-7 rounded-full"
            referrerPolicy="no-referrer"
          />
        ) : (
          <span
            aria-hidden="true"
            data-testid="avatar"
            className="flex h-7 w-7 items-center justify-center rounded-full bg-signal-soft text-[13px] font-bold text-signal-text"
          >
            {me?.name?.trim().charAt(0).toUpperCase()}
          </span>
        )}
        <span data-testid="who">{me?.name}</span>
      </button>
      {open && (
        <div role="menu" className="panel absolute right-0 z-20 mt-1 min-w-40 p-1 shadow-md">
          {me?.email && <p className="px-2.5 py-1.5 text-xs text-ink-muted">{me.email}</p>}
          <button
            type="button"
            role="menuitem"
            onClick={onSignOut}
            className="w-full rounded-lg px-2.5 py-1.5 text-left text-[13.5px] text-ink hover:bg-ground"
          >
            Sign out
          </button>
        </div>
      )}
    </div>
  );
}
