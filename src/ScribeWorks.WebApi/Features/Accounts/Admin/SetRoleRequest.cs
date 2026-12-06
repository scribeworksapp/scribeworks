namespace ScribeWorks.WebApi.Features.Accounts.Admin;

// PUT /api/admin/people/{id}/role (C3). Role is "admin" or "member".
public sealed record SetRoleRequest(string? Role);
