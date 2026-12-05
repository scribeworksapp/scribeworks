namespace ScribeWorks.WebApi.Features.Accounts.Invites;

// POST /api/admin/invites (C2). Role is "member" or "admin"; 1 to 50 emails.
public sealed record InvitesRequest(IReadOnlyList<string>? Emails, string? Role);
