import { Navigate, useSearchParams } from 'react-router-dom';
import { useAuthOptions, useAuthOptionsStatus } from '../AuthOptionsContext';
import { GoogleGlyph } from '../components/icons';
import { AlertNotice } from './invite/AlertNotice';
import { InviteBrand } from './invite/InviteBrand';
import { PasswordSignInForm } from './signIn/PasswordSignInForm';

// The server's SignInErrors codes, as messages.
const ERRORS: Record<string, string> = {
  cancelled: 'Sign-in was cancelled.',
  failed: 'Sign-in failed. Please try again.',
  unverified: 'Google has not verified that email address.',
  rejected: 'Your account is turned off. Ask an admin.',
};

// W3 and W6: Google, plus an email form while the server's app-store review account is on (SCR-1020). The line under the
// button follows the server's sign-up mode. The button is a plain link, so the browser leaves for Google.
export function SignInPage() {
  const [params] = useSearchParams();
  const returnTo = params.get('returnTo') ?? '/';
  const error = params.get('error');
  const options = useAuthOptions();
  const loadFailed = useAuthOptionsStatus() === 'failed';

  const email = params.get('email');
  const startUrl = `/api/auth/google?returnTo=${encodeURIComponent(returnTo)}`;
  const notInvited = error === 'not_invited';
  const domains = options?.allowedDomains ?? [];

  // Behind a proxy there is no Google sign-in: the gate shows the app or W17 (C7).
  if (options?.mode === 'proxy') return <Navigate to="/" replace />;

  return (
    <InviteBrand>
      <h1 className="sr-only">Sign in</h1>
      {notInvited ? (
        <>
          {/* New copy, not in the mock-up: the fallback when the redirect carries no email. */}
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
            Transcripts of anything you record, stored on a server you run.
          </p>
          {error && <AlertNotice title={ERRORS[error] ?? ERRORS.failed} />}
          {loadFailed && (
            // New copy, not in the mock-up.
            <AlertNotice title="We couldn't reach the server. Reload to try again." />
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
          {options?.password && <PasswordSignInForm returnTo={returnTo} />}
          {options && !options.google && !options.password && (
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
