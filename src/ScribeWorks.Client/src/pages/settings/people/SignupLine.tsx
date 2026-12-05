import type { People } from '../../../api/peopleTypes';

const mono = 'font-mono text-[12.5px] font-semibold text-ink';

// The sign-up rules this server runs with, in words. The invite-only wording is not in the mock-up.
export function SignupLine({ signup }: { signup: People['signup'] }) {
  const domains = signup.allowedDomains;
  return (
    <p className="text-meta text-ink-muted">
      {signup.mode === 'invite_only' ? (
        <>
          This server is invite only (<code className={mono}>SCRIBEWORKS_SIGNUP_ENABLED=false</code>
          ). Only people with an invite link can join.
        </>
      ) : (
        <>
          New people wait for approval (
          <code className={mono}>SCRIBEWORKS_SIGNUP_ENABLED=true</code>
          ).
        </>
      )}
      {domains.length > 0 && (
        <>
          {' '}
          People from <b className="text-ink">{domains.join(', ')}</b> are approved straight away (
          <code className={mono}>SCRIBEWORKS_ALLOWED_DOMAINS</code>).
        </>
      )}{' '}
      Invited people skip the wait.
    </p>
  );
}
