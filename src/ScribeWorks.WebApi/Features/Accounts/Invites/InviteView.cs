namespace ScribeWorks.WebApi.Features.Accounts.Invites;

// GET /api/invites/{token} (C2, invite.json): what the invite page shows. Role is "member" or "admin".
public sealed record InviteView(string Email, string Role, string InvitedByName, string ExpiresLabel);
