import type { InviteLink, SkippedInvite } from '../../../../api/adminInvitesTypes';

export const namePart = (email: string) => email.split('@')[0] || email;

// Copy all: one line per person, so the admin can paste the lot into a message.
export const copyAllText = (links: InviteLink[]) =>
  links.map((link) => `${link.email}: ${link.url}`).join('\n');

export const skippedText = (skipped: SkippedInvite) =>
  skipped.reason === 'already_member'
    ? `${skipped.email} is already a member`
    : `${skipped.email} isn't an email address`;
