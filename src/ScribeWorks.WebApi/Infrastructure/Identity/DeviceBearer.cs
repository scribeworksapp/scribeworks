namespace ScribeWorks.WebApi.Infrastructure.Identity;

// The device bearer scheme (the phone). SELECTOR_SCHEME is the app's default scheme: it forwards a request that presents a
// device bearer to SCHEME, and every other request to the cookie scheme.
//
// A request presents a device bearer with X-ScribeWorks-Key when sent, otherwise with an Authorization bearer header,
// anywhere, or with SignalR's access_token query value on /hubs only (a phone's WebSocket can't always send headers).
// /api never reads the query value, so a secret that leaked into a URL can't call the API.
public static class DeviceBearer
{
    public const string SCHEME = "DeviceBearer";

    public const string SELECTOR_SCHEME = "ScribeWorks";

    public const string KEY_HEADER = "X-ScribeWorks-Key";

    public const string ACCESS_TOKEN_QUERY = "access_token";

    private const string BEARER_PREFIX = "Bearer ";

    private static readonly PathString HUBS_PREFIX = new("/hubs");

    public static bool IsPresentedOn(HttpRequest request) => SecretOf(request) != null;

    // The secret the request presents, unchecked: X-ScribeWorks-Key when present, else the Authorization bearer value, or
    // else the access_token query on /hubs.
    public static string? SecretOf(HttpRequest request)
    {
        if (KeyHeaderValue(request) is { } key)
        {
            return key;
        }
        var authorization = request.Headers.Authorization.ToString();
        if (authorization.StartsWith(BEARER_PREFIX, StringComparison.OrdinalIgnoreCase))
        {
            return authorization[BEARER_PREFIX.Length..].Trim();
        }
        if (!request.Path.StartsWithSegments(HUBS_PREFIX, StringComparison.OrdinalIgnoreCase))
        {
            return null;
        }
        var query = request.Query[ACCESS_TOKEN_QUERY];
        return query.Count == 1 && !string.IsNullOrEmpty(query[0]) ? query[0] : null;
    }

    private static string? KeyHeaderValue(HttpRequest request)
    {
        if (!request.Headers.TryGetValue(KEY_HEADER, out var values))
        {
            return null;
        }
        if (values.Count != 1)
        {
            return null;
        }
        var value = values[0];
        return string.IsNullOrEmpty(value) ? null : value;
    }
}
