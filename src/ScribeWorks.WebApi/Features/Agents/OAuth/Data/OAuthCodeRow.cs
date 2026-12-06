namespace ScribeWorks.WebApi.Features.Agents.OAuth.Data;

// An authorization code, stored by its SHA-256 hash. Single use. It carries the connection that Allow created.
public class OAuthCodeRow
{
    public required string CodeHash { get; set; }

    public required string ClientId { get; set; }

    public Guid UserId { get; set; }

    public Guid ConnectionId { get; set; }

    public required string RedirectUri { get; set; }

    public required string CodeChallenge { get; set; }

    public required string Scope { get; set; }

    public required string Resource { get; set; }

    public DateTimeOffset ExpiresAt { get; set; }

    public DateTimeOffset? RedeemedAt { get; set; }
}
