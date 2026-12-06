namespace ScribeWorks.WebApi.Features.Accounts.Invites.Data;

// A one-time invite for one email. Only the SHA-256 of the token is stored. Soft only: UsedAt, CancelledAt.
public class Invite
{
    public Guid Id { get; set; }

    // Lowercase.
    public required string Email { get; set; }

    public bool IsAdmin { get; set; }

    public required string TokenHash { get; set; }

    public Guid InvitedByUserId { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }

    public DateTimeOffset? UsedAt { get; set; }

    public Guid? UsedByUserId { get; set; }

    public DateTimeOffset? CancelledAt { get; set; }
}
