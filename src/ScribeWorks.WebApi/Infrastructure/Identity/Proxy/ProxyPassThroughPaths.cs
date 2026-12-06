#pragma warning disable AG0003 // the contract takes the whole HttpContext: the request and its Items are both read
namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// Paths where proxy identity is never read: they carry their own credentials, so the proxy must let them through untouched.
// An app request (the phone's /api/app/, which AppPathMiddleware rewrites to /api/ before anything reads the path) is
// pass-through too. Matching is case-insensitive and by path segment, so /healthz is not /health.
public static class ProxyPassThroughPaths
{
    public static IReadOnlyList<PassThroughPath> All { get; } =
    [
        new("/api/app/", "The phone: uploads, reads, live updates and the sign-in code exchange, each with the phone's own key"),
        new("/api/hooks/fetch", "Webhook receivers fetch a payload with the token in their delivery"),
        new("/health", "Health checks"),
        new("/mcp", "AI agents, with their own OAuth tokens"),
        new("/.well-known/oauth-protected-resource", "Agents discover how to sign in"),
        new("/.well-known/oauth-authorization-server", "Agents discover how to sign in"),
        new("/oauth/token", "Agents swap and refresh their tokens"),
        new("/oauth/register", "Agents swap and refresh their tokens"),
        new("/oauth/revoke", "Agents swap and refresh their tokens"),
    ];

    private static readonly PathString[] PREFIXES = All.Select(entry => new PathString(entry.Path.TrimEnd('/'))).ToArray();

    public static bool IsPassThrough(HttpContext context)
        => AppPath.IsAppRequest(context) || PREFIXES.Any(prefix => context.Request.Path.StartsWithSegments(prefix, StringComparison.OrdinalIgnoreCase));
}
