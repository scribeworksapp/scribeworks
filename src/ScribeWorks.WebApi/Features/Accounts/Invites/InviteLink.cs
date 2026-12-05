namespace ScribeWorks.WebApi.Features.Accounts.Invites;

// One invite link (C2, invite-link.json): the url is the only time the token is shown. ExpiresLabel is formatted by the server.
public sealed record InviteLink(Guid InviteId, string Email, string Url, string ExpiresLabel);
