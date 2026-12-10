using ScribeWorks.WebApi.Features.DeviceSessions;

namespace ScribeWorks.WebApi.Infrastructure;

// SCRIBEWORKS_PUBLIC_URL is the address in links. SCRIBEWORKS_EXTRA_PUBLIC_URLS lists other absolute http(s) origins
// that are this same server, such as a second ingress hostname. When the request's host matches one of them, the
// phone's sign-in issuer is that configured origin, so a phone that opened the extra host is not sent back to the
// canonical one. The match is the host only: the request's scheme is not trusted, and X-Forwarded-Host is not read.
// A host that matches nothing keeps today's issuer: the canonical URL, or the request's own origin when that is unset.
public static class PublicOrigins
{
    public const string EXTRA_URLS_SETTING = "SCRIBEWORKS_EXTRA_PUBLIC_URLS";

    public static IReadOnlyList<string> Extra(IConfiguration configuration) => Parse(configuration[EXTRA_URLS_SETTING]);

    // Empty is fine. An entry that isn't an absolute http(s) URL, or that carries a user name, stops startup.
    public static IReadOnlyList<string> Parse(string? value)
    {
        if (string.IsNullOrWhiteSpace(value))
        {
            return [];
        }
        var urls = new List<string>();
        foreach (var entry in value.Split(',', StringSplitOptions.TrimEntries | StringSplitOptions.RemoveEmptyEntries))
        {
            if (!Uri.TryCreate(entry, UriKind.Absolute, out var uri)
                || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps)
                || string.IsNullOrEmpty(uri.Host)
                || !string.IsNullOrEmpty(uri.UserInfo))
            {
                throw new InvalidOperationException(
                    $"{EXTRA_URLS_SETTING} has '{entry}', which isn't an absolute http(s) URL. Separate entries with commas.");
            }
            urls.Add(entry.TrimEnd('/'));
        }
        return urls;
    }

    public static string Issuer(IConfiguration configuration, string requestOrigin)
    {
        var canonical = configuration[DeviceSignIn.PUBLIC_URL_SETTING];
        if (ConfiguredForHost(canonical, Extra(configuration), requestOrigin) is { } matched)
        {
            return matched;
        }
        return (string.IsNullOrWhiteSpace(canonical) ? requestOrigin : canonical).TrimEnd('/');
    }

    private static string? ConfiguredForHost(string? canonical, IReadOnlyList<string> extras, string requestOrigin)
    {
        if (!Uri.TryCreate(requestOrigin, UriKind.Absolute, out var request) || string.IsNullOrEmpty(request.Host))
        {
            return null;
        }
        return Candidates(canonical, extras)
            .FirstOrDefault(candidate => Uri.TryCreate(candidate, UriKind.Absolute, out var configured)
                && string.Equals(configured.Host, request.Host, StringComparison.OrdinalIgnoreCase))
            ?.TrimEnd('/');
    }

    private static IEnumerable<string> Candidates(string? canonical, IReadOnlyList<string> extras)
        => string.IsNullOrWhiteSpace(canonical) ? extras : extras.Prepend(canonical);
}
