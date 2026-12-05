import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import type { AuthOptions } from '../api/authOptionsTypes';
import { GoogleGlyph } from '../components/icons';
import lockupDark from '../assets/lockup-dark.svg';
import lockupLight from '../assets/lockup-light.svg';

// The server's SignInErrors codes, as messages.
const ERRORS: Record<string, string> = {
  cancelled: 'Sign-in was cancelled.',
  failed: 'Sign-in failed. Please try again.',
  unverified: 'Google has not verified that email address.',
  rejected: 'An admin has turned this account down.',
};

// W3: Google only in v1. The button is a plain link, so the browser leaves for Google.
export function SignInPage() {
  const [params] = useSearchParams();
  const returnTo = params.get('returnTo') ?? '/';
  const error = params.get('error');
  const [options, setOptions] = useState<AuthOptions | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    api.get<AuthOptions>('/api/auth/options').then(setOptions, () => setLoadFailed(true));
  }, []);

  return (
    <div className="grid min-h-screen place-items-center px-6">
      <div className="panel grid w-full max-w-[380px] justify-items-center gap-8 rounded-2xl p-8 text-center">
        <picture>
          <source media="(prefers-color-scheme: dark)" srcSet={lockupDark} />
          <img src={lockupLight} alt="ScribeWorks" className="h-[30px] w-auto" />
        </picture>
        <h1 className="sr-only">Sign in</h1>
        <p className="text-[15px] text-ink-muted">
          Private transcripts of anything you record, on a server you run.
        </p>
        {error && (
          <p role="alert" className="text-[14px] text-danger">
            {ERRORS[error] ?? ERRORS.failed}
          </p>
        )}
        {loadFailed && (
          <p role="alert" className="text-[14px] text-danger">
            We couldn&apos;t reach the server. Reload to try again.
          </p>
        )}
        {options?.google && (
          <a
            className="btn-signal h-11 w-full gap-2.5 rounded-xl py-0 text-[15px] font-semibold no-underline"
            href={`/api/auth/google?returnTo=${encodeURIComponent(returnTo)}`}
          >
            <GoogleGlyph size={22} />
            Continue with Google
          </a>
        )}
        {options && !options.google && (
          <p role="status" className="text-[14px] text-ink-muted">
            Google sign-in isn&apos;t set up on this server. Set SCRIBEWORKS_GOOGLE_CLIENT_ID and
            SCRIBEWORKS_GOOGLE_CLIENT_SECRET, then restart it.
          </p>
        )}
        <p className="text-[13px] text-ink-muted">
          New accounts wait until an admin approves them. The first admin is set when the server is
          installed.
        </p>
      </div>
    </div>
  );
}
