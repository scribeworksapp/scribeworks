namespace ScribeWorks.WebApi.Features.Accounts.Invites;

// POST /api/admin/invites (C2, invites-created.json).
public sealed record InvitesCreatedView(IReadOnlyList<InviteLink> Links, IReadOnlyList<SkippedInvite> Skipped);
