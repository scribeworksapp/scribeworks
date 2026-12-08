import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ApiError, api } from '../../api/client';
import { AlertNotice } from '../invite/AlertNotice';

// POST /api/auth/password's answer when the pair matched: where to go next.
type PasswordSignInView = { returnTo: string };

const REFUSED = "That email and password don't match an account on this server.";
const TOO_MANY = 'Too many attempts. Wait a minute, then try again.';
const FAILED = "Sign-in didn't work. Try again.";

type Step =
  | { kind: 'closed' }
  | { kind: 'open'; error: string | null }
  | { kind: 'sending' }
  | { kind: 'signedIn' };

function messageOf(error: unknown): string {
  if (error instanceof ApiError && error.status === 401) return REFUSED;
  if (error instanceof ApiError && error.status === 429) return TOO_MANY;
  return FAILED;
}

// The sign-in page's email and password form (SCR-1020), shown only when the server offers password sign-in: its app-store
// review account. A quiet link reveals it. On success the server has started the session cookie and says where to go, the
// same local path Google sign-in would land on, so a full-page navigation follows it (it may be /device-sign-in, the
// phone's confirm page).
export function PasswordSignInForm({ returnTo }: { returnTo: string }) {
  const [step, setStep] = useState<Step>({ kind: 'closed' });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const emailInput = useRef<HTMLInputElement>(null);
  const error = step.kind === 'open' ? step.error : null;

  // Opening the form focuses the email field.
  useEffect(() => {
    if (step.kind === 'open' && step.error === null) emailInput.current?.focus();
  }, [step]);

  if (step.kind === 'closed') {
    return (
      <button
        type="button"
        aria-expanded={false}
        className="justify-self-center text-[13px] text-ink-muted underline hover:text-ink"
        onClick={() => setStep({ kind: 'open', error: null })}
      >
        Sign in with email
      </button>
    );
  }

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setStep({ kind: 'sending' });
    try {
      const view = await api.post<PasswordSignInView>('/api/auth/password', {
        email,
        password,
        returnTo,
      });
      setStep({ kind: 'signedIn' });
      window.location.assign(view.returnTo);
    } catch (failure) {
      setStep({ kind: 'open', error: messageOf(failure) });
    }
  };

  const busy = step.kind !== 'open';

  return (
    <form
      aria-label="Sign in with email"
      className="grid w-full gap-3 text-left"
      onSubmit={(event) => void submit(event)}
    >
      <label className="grid gap-1 text-[14px] font-medium text-ink">
        Email
        <input
          ref={emailInput}
          className="field"
          type="email"
          autoComplete="username"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </label>
      <label className="grid gap-1 text-[14px] font-medium text-ink">
        Password
        <input
          className="field"
          type="password"
          autoComplete="current-password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
        />
      </label>
      {error !== null && <AlertNotice title={error} />}
      <button
        type="submit"
        className="btn-ghost h-11 w-full rounded-xl py-0 text-[15px]"
        disabled={busy}
        aria-busy={busy}
      >
        Sign in
      </button>
    </form>
  );
}
