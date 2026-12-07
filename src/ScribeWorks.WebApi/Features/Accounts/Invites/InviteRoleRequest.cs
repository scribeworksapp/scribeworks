namespace ScribeWorks.WebApi.Features.Accounts.Invites;

// PUT /api/admin/invites/{id}/role (C5). Role is "member" or "admin".
public sealed record InviteRoleRequest(string? Role);
