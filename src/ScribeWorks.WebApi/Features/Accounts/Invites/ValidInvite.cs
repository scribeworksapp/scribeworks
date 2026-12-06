namespace ScribeWorks.WebApi.Features.Accounts.Invites;

// An invite that can be accepted right now: what sign-in needs to compare and apply (C2).
public sealed record ValidInvite(Guid InviteId, string Email, bool IsAdmin);
