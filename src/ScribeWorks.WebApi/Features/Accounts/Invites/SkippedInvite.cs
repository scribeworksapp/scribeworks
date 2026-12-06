namespace ScribeWorks.WebApi.Features.Accounts.Invites;

// An email that got no invite (C2). Reason is "already_member" or "invalid_email".
public sealed record SkippedInvite(string Email, string Reason);
