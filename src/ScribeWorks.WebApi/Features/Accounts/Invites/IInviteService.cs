namespace ScribeWorks.WebApi.Features.Accounts.Invites;

// Invites (C2). Not-found cases throw NotFoundException("invite_not_found"); used and expired ones GoneException
// ("invite_used", "invite_expired"). A token that is not 43 characters of [A-Za-z0-9_-] is invite_not_found.
public interface IInviteService
{
    // ConflictException("proxy_sign_in") when proxy sign-in is on (D9). 1 to 50 emails (BadRequestException no_emails / too_many_emails, bad_role for a role that is not member or admin).
    // origin is the request's own, "{scheme}://{host}", for InviteLinks.
    Task<InvitesCreatedView> CreateAsync(IReadOnlyList<string>? emails, string? role, string origin);

    // A new token for an open invite; the old link stops working. NotFound for an unknown, used or cancelled invite.
    Task<InviteLink> ReissueAsync(Guid inviteId, string origin);

    // Soft cancel. NotFound for an unknown, used or cancelled invite.
    Task CancelAsync(Guid inviteId);

    // Changes the role an open invite gives (C5): "member" or "admin", else BadRequestException("bad_role"). NotFound for an
    // unknown, used or cancelled invite.
    Task SetRoleAsync(Guid inviteId, string? role);

    // For the invite page.
    Task<InviteView> LookupAsync(string token);

    // For sign-in: the invite behind the token, or the exception for why it can't be used.
    Task<ValidInvite> FindValidAsync(string token);

    // Records that this person accepted the invite behind token, only while it is still valid: the row must still hold this
    // token's hash and be unused, uncancelled and unexpired (a re-issue, cancel or use since FindValidAsync fails it).
    // NotFoundException when no row matched.
    Task MarkUsedAsync(Guid inviteId, Guid userId, string token);
}
