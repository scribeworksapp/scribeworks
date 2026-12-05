import { useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { getInvite } from '../api/invites';
import type { InviteLookup } from '../api/inviteTypes';
import { GoogleGlyph } from '../components/icons';
import { AlertNotice } from './invite/AlertNotice';
import { InviteBrand } from './invite/InviteBrand';
import { inviteErrorMessage, inviteSignInUrl } from './invite/inviteErrors';

// W7: accept an invite. The lookup is anonymous. A failed lookup (404/410) and the server's
// ?error= redirect both show S14's words and no button.
export function InvitePage() {
  const { token = '' } = useParams();
  const [params] = useSearchParams();
  const errorParam = params.get('error');
  const [invite, setInvite] = useState<InviteLookup | null>(null);
  const [lookupError, setLookupError] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    getInvite(token)
      .then(setInvite, (error: unknown) => {
        if (error instanceof ApiError && error.status === 410)
          setLookupError(error.message === 'invite_expired' ? 'invite_expired' : 'invite_used');
        else if (error instanceof ApiError && error.status === 404)
          setLookupError('invite_not_found');
        else setLookupError('unreachable');
      })
      .finally(() => setLoaded(true));
  }, [token]);

  const code = errorParam ?? lookupError;
  const message = code === 'unreachable' ? null : code && inviteErrorMessage(code, invite);

  return (
    <InviteBrand>
      {!loaded && <p className="text-[14px] text-ink-muted">Checking the invite…</p>}
      {loaded && code === 'unreachable' && (
        <AlertNotice title="We couldn't reach the server. Reload to try again." />
      )}
      {loaded && message && <AlertNotice title={message} />}
      {loaded && message && (
        <Link
          className="btn-ghost h-11 w-full rounded-xl py-0 text-[15px] no-underline"
          to="/sign-in"
        >
          Go to sign-in
        </Link>
      )}
      {loaded && invite && !message && (
        <>
          <h1 className="text-[20px] font-bold text-ink">
            {invite.invitedByName} invited you to ScribeWorks
          </h1>
          <p className="text-[15px] text-ink-muted">
            You&apos;ll join {window.location.host} as a <b className="text-ink">{invite.role}</b>.
            Sign in with the Google account for <b className="text-ink">{invite.email}</b>.
          </p>
          <a
            className="btn-signal h-11 w-full gap-2.5 rounded-xl py-0 text-[15px] font-semibold no-underline"
            href={inviteSignInUrl(token)}
          >
            <GoogleGlyph size={22} />
            Continue with Google
          </a>
          <p className="text-[13px] text-ink-muted">
            The link works once and expires on {invite.expiresLabel}. No admin approval needed.
          </p>
        </>
      )}
    </InviteBrand>
  );
}
