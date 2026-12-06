namespace ScribeWorks.WebApi.Features.Agents.Connections;

// One agent a person allowed on the consent screen. The client name and site are copied here, so the list still reads
// right if the client row is ever gone. RefreshExpiresAt is when its refresh token runs out (S13).
public class AgentConnection
{
    public const int NAME_MAX = 200;

    public Guid Id { get; set; }

    public Guid UserId { get; set; }

    public required string ClientId { get; set; }

    public required string ClientName { get; set; }

    public required string ClientSite { get; set; }

    public required string Scope { get; set; }

    public DateTimeOffset ConnectedAt { get; set; }

    public DateTimeOffset? LastUsedAt { get; set; }

    public DateTimeOffset RefreshExpiresAt { get; set; }

    public DateTimeOffset? RevokedAt { get; set; }
}
