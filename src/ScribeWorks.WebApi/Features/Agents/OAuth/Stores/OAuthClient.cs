namespace ScribeWorks.WebApi.Features.Agents.OAuth.Stores;

// A registered client. ClientName is what people see on the consent screen, such as "Claude". Site is the host of its
// client_uri, or of its first redirect URI when it gave none.
public sealed record OAuthClient(string ClientId, string ClientName, string? ClientUri, IReadOnlyList<string> RedirectUris, DateTimeOffset CreatedAt)
{
    public string Site => HostOf(ClientUri) ?? HostOf(RedirectUris.FirstOrDefault()) ?? "";

    private static string? HostOf(string? url)
    {
        if (url == null || !Uri.TryCreate(url, UriKind.Absolute, out var uri))
        {
            return null;
        }
        return uri.Host.Length > 0 ? uri.Host : uri.Scheme;
    }
}
