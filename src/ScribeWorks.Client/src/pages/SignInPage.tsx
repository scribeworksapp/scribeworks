import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api/client';
import type { AuthOptions } from '../api/authOptionsTypes';
import { GoogleGlyph } from '../components/icons';
import { AlertNotice } from './invite/AlertNotice';
import { InviteBrand } from './invite/InviteBrand';

// The server's SignInErrors codes, as messages.
const ERRORS: Record<string, string> = {
  cancelled: 'Sign-in was cancelled.',
  failed: 'Sign-in failed. Please try again.',
  unverified: 'Google has not verified that email address.',
  rejected: 'Your account is turned off. Ask an admin.',
};

// W3 and W6: Google only. The line under the button follows the server's sign-up mode.
//  The button is a plain link, so the browser leaves for Google.
export function SignInPage() {
  const [params] = useSearchParams();
  const returnTo = params.get('returnTo') ?? '/';
  const error = params.get('error');
  const [options, setOptions] = useState<AuthOptions | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);

  useEffect(() => {
    api.get<AuthOptions>('/api/auth/options').then(setOptions, () => setLoadFailed(true));
  }, []);

  const email = params.get('email');
  const startUrl = `/api/auth/google?returnTo=${encodeURIComponent(returnTo)}`;
  const notInvited = error === 'not_invited';
  const domains = options?.allowedDomains ?? [];

  return (
    <InviteBrand>
      <h1 className="sr-only">Sign in</h1>
      {notInvited ? (
        <>
          <AlertNotice title={email ? `No account for ${email}` : 'No account for this address'}>
            This server is invite only. Ask an admin for an invite link, then open it.
          </AlertNotice>
          {options?.google && (
            <a
              className="btn-ghost h-11 w-full rounded-xl py-0 text-[15px] no-underline"
              href={startUrl}
            >
              Use another Google account
            </a>
          )}
        </>
      ) : (
        <>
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
              href={startUrl}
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
          {options?.signupMode === 'approval' && (
            <p className="text-[13px] text-ink-muted">
              New here? Sign in and an admin approves you.
              {domains.length > 0 && (
                <>
                  {' '}
                  People from <b className="text-ink">{domains.join(', ')}</b> get in straight away.
                </>
              )}
            </p>
          )}
          {options?.signupMode === 'invite_only' && (
            <p className="text-[13px] text-ink-muted">
              This server is invite only. If you don&apos;t have an account, ask an admin for an
              invite link.
            </p>
          )}
        </>
      )}
    </InviteBrand>
  );
}
