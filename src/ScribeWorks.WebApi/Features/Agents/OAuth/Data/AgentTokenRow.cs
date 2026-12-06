namespace ScribeWorks.WebApi.Features.Agents.OAuth.Data;

// An access or refresh token of a connection, stored by its SHA-256 hash. Revoking a connection revokes its tokens.
public class AgentTokenRow
{
    public Guid Id { get; set; }

    public Guid ConnectionId { get; set; }

    public AgentTokenKind Kind { get; set; }

    public required string Hash { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }

    // Refresh tokens only: set when it is rotated, so a second use is a replay.
    public DateTimeOffset? UsedAt { get; set; }

    public DateTimeOffset? RevokedAt { get; set; }
}
