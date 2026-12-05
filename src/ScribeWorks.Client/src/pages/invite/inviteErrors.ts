import type { InviteLookup } from '../../api/inviteTypes';

// S14: the invite page's failure codes, as words. wrong_account needs the invite's email.
export const LOOKUP_NOT_NEEDED = ['invite_used', 'invite_expired', 'invite_not_found'];

export function inviteErrorMessage(code: string, invite: InviteLookup | null): string | null {
  switch (code) {
    case 'wrong_account':
      return invite
        ? `This invite is for ${invite.email}. Sign in with that account.`
        : // New copy, not in the mock-up: wrong_account when the lookup failed, so no email is known.
          'This invite is for a different account. Sign in with the account it was sent to.';
    case 'invite_used':
      return 'This invite was already used.';
    case 'invite_expired':
      // New copy, not in the mock-up (S14 only words used and wrong account).
      return 'This invite has expired. Ask an admin for a new one.';
    case 'invite_not_found':
      // New copy, not in the mock-up.
      return "This invite link isn't valid. Ask an admin for a new one.";
    default:
      return null;
  }
}

// The start URL the invite's button opens.
export const inviteSignInUrl = (token: string) =>
  `/api/auth/google?returnTo=${encodeURIComponent('/')}&invite=${encodeURIComponent(token)}`;
