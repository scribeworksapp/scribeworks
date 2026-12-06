import type { ProxyRefusal } from '../api/authOptionsTypes';
import { InviteBrand } from './invite/InviteBrand';

// W17: replaces the sign-in page in proxy mode, for a page load with no identity and no session. It has no sign-in
// button, because ScribeWorks can't start the proxy's sign-in. A disabled account gets the same layout.
export function NoIdentityPage({
  proxyName,
  refused,
}: {
  proxyName: string;
  refused: ProxyRefusal | null;
}) {
  const disabled = refused === 'account_disabled';
  return (
    <InviteBrand>
      <h1 className="text-lg font-bold text-ink">
        {disabled ? 'Your account is turned off' : `No sign-in arrived from ${proxyName}`}
      </h1>
      {disabled ? (
        <p className="text-[14px] text-ink-muted">Your account is turned off. Ask an admin.</p>
      ) : (
        <>
          <p className="text-[14px] text-ink-muted">
            This server lets your company&apos;s identity proxy sign people in, and this request
            didn&apos;t come through it, or came without your details.
          </p>
          <p className="text-[13px] text-ink-muted">
            Open ScribeWorks at the address your company gave you. If that&apos;s what you did, tell
            whoever runs it: the proxy isn&apos;t sending the sign-in header.
          </p>
        </>
      )}
      <button
        type="button"
        className="btn-ghost h-11 w-full rounded-xl py-0 text-[15px]"
        onClick={() => window.location.reload()}
      >
        Try again
      </button>
    </InviteBrand>
  );
}
