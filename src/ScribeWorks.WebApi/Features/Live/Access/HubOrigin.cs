namespace ScribeWorks.WebApi.Features.Live.Access;

// Whether a request's Origin header names another site. Origins are compared by scheme, host and port, so a public URL with
// a path or a trailing slash, or a default port written out, still matches the Origin a browser sends. An Origin that is
// not an absolute http(s) URL (such as "null", from a sandboxed frame or a file) is foreign, and so is every Origin when
// the public URL itself is not one (fail closed; HubOriginGuard logs it).
public static class HubOrigin
{
    public static bool IsForeign(HttpRequest request, string? publicUrl)
    {
        var origin = request.Headers.Origin.ToString();
        if (origin.Length == 0)
        {
            return false;
        }
        var own = string.IsNullOrWhiteSpace(publicUrl) ? $"{request.Scheme}://{request.Host.Value}" : publicUrl;
        return !(TryParse(origin, out var sent) && TryParse(own, out var expected)
            && Uri.Compare(sent, expected, UriComponents.SchemeAndServer, UriFormat.UriEscaped, StringComparison.OrdinalIgnoreCase) == 0);
    }

    // Unset (the request's own origin is used) or an absolute http(s) URL.
    public static bool IsUsablePublicUrl(string? publicUrl) => string.IsNullOrWhiteSpace(publicUrl) || TryParse(publicUrl, out _);

    private static bool TryParse(string value, out Uri uri)
        => Uri.TryCreate(value, UriKind.Absolute, out uri!) && (uri.Scheme == Uri.UriSchemeHttp || uri.Scheme == Uri.UriSchemeHttps);
}
