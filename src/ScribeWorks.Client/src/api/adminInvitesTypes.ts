import type { PersonRole } from './peopleTypes';

// C2: the admin side. One link per invite; the full URL is shown once, so the SPA keeps it only while open.
export type InviteLink = { inviteId: string; email: string; url: string; expiresLabel: string };

export type SkippedReason = 'already_member' | 'invalid_email';
export type SkippedInvite = { email: string; reason: SkippedReason };

// POST /api/admin/invites. 400 no_emails | too_many_emails.
export type CreateInvitesRequest = { emails: string[]; role: PersonRole };
export type InvitesCreated = { links: InviteLink[]; skipped: SkippedInvite[] };
