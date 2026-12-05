namespace ScribeWorks.WebApi.Infrastructure.Identity;

// The device bearer scheme (the phone). SELECTOR_SCHEME is the app's default scheme: it forwards a request that carries an
// Authorization bearer header to SCHEME, and every other request to the cookie scheme.
public static class DeviceBearer
{
    public const string SCHEME = "DeviceBearer";

    public const string SELECTOR_SCHEME = "ScribeWorks";

    private const string BEARER_PREFIX = "Bearer ";

    public static bool IsPresentedOn(HttpRequest request)
        => request.Headers.Authorization.ToString().StartsWith(BEARER_PREFIX, StringComparison.OrdinalIgnoreCase);
}
