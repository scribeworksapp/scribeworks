import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { PhoneIcon } from './components/icons';
import { useAuthOptions } from './AuthOptionsContext';
import { useMe, useSignOut } from './SignInGate';

// The top bar's person slot: name and photo, and a menu with Sign out.
export function PersonMenu() {
  const me = useMe();
  const signOut = useSignOut();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const options = useAuthOptions();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const proxy = options?.mode === 'proxy' ? options.proxy : null;

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onDown);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onDown);
    };
  }, [open]);

  const onSignOut = async () => {
    await signOut();
    // Behind a proxy the person leaves for the proxy's own sign-out page (D11).
    if (proxy?.signOutUrl) window.location.assign(proxy.signOutUrl);
    else navigate('/sign-in');
  };

  return (
    <div className="relative" ref={root}>
      <button
        ref={trigger}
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
        <div role="menu" className="panel absolute right-0 z-20 mt-1 min-w-56 p-1 shadow-md">
          {me?.email && (
            <p data-testid="menu-identity" className="px-2.5 py-1.5 text-xs text-ink-muted">
              {me.email} · {me.isAdmin ? 'Admin' : 'Member'}
            </p>
          )}
          {proxy && (
            <p
              data-testid="proxy-explanation"
              className="max-w-64 px-2.5 py-1.5 text-xs text-ink-muted"
            >
              You're signed in through {proxy.name}, your company's identity proxy. ScribeWorks has
              no password for you, and your name comes from the proxy.
              {!proxy.signOutUrl && ` To sign out, sign out of ${proxy.name}.`}
            </p>
          )}
          <Link
            to="/settings/phones"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13.5px] text-ink no-underline hover:bg-ground"
          >
            <PhoneIcon size={15} />
            Your phones
          </Link>
          {(!proxy || proxy.signOutUrl) && (
            <button
              type="button"
              role="menuitem"
              onClick={onSignOut}
              className="w-full rounded-lg px-2.5 py-1.5 text-left text-[13.5px] text-ink hover:bg-ground"
            >
              Sign out
            </button>
          )}
        </div>
      )}
    </div>
  );
}
