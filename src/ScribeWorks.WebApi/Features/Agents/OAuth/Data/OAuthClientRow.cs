namespace ScribeWorks.WebApi.Features.Agents.OAuth.Data;

// A client registered through dynamic client registration. ClientUri is the site it gave, when it gave one.
public class OAuthClientRow
{
    public required string ClientId { get; set; }

    public required string ClientName { get; set; }

    public string? ClientUri { get; set; }

    public required string RedirectUrisJson { get; set; }

    public DateTimeOffset CreatedAt { get; set; }
}
