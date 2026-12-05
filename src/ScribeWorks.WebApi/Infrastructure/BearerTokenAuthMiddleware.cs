using System.Security.Cryptography;
using System.Text;

namespace ScribeWorks.WebApi.Infrastructure;

// A static bearer token (env SCRIBEWORKS_API_TOKEN) protects /api. Fail closed: with
// no token configured, everything except /health is rejected.
//
// SCRIBEWORKS_API_EXTRA_TOKENS is a comma-separated list of further tokens accepted
// alongside it, so another app gets its own token rather than a copy of yours,
// and either can be rotated alone.
public class BearerTokenAuthMiddleware
{
    private const string BEARER_PREFIX = "Bearer ";
    private static readonly PathString[] PROTECTED_PREFIXES = [new("/api")];
    private static readonly PathString HEALTH_PATH = new("/health");

    private readonly RequestDelegate _next;
    private readonly List<byte[]> _tokens;

    public BearerTokenAuthMiddleware(RequestDelegate next, IConfiguration configuration)
    {
        _next = next;
        _tokens = (configuration["SCRIBEWORKS_API_EXTRA_TOKENS"] ?? "")
            .Split(',', StringSplitOptions.TrimEntries)
            .Prepend(configuration["SCRIBEWORKS_API_TOKEN"])
            .Where(token => !string.IsNullOrEmpty(token))
            .Select(token => Encoding.UTF8.GetBytes(token!))
            .ToList();
    }

    // AG0003 is about helpers taking the whole HttpContext; a middleware's
    // InvokeAsync has to, it is the shape ASP.NET calls.
#pragma warning disable AG0003
    public async Task InvokeAsync(HttpContext context)
#pragma warning restore AG0003
    {
        var path = context.Request.Path;

        if (_tokens.Count == 0)
        {
            if (path.StartsWithSegments(HEALTH_PATH))
            {
                await _next(context);
                return;
            }
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return;
        }

        if (PROTECTED_PREFIXES.Any(prefix => path.StartsWithSegments(prefix)) && !IsAuthorized(context.Request))
        {
            context.Response.StatusCode = StatusCodes.Status401Unauthorized;
            return;
        }

        await _next(context);
    }

    private bool IsAuthorized(HttpRequest request)
    {
        var header = request.Headers.Authorization.ToString();
        if (!header.StartsWith(BEARER_PREFIX, StringComparison.Ordinal))
        {
            return false;
        }
        var presented = Encoding.UTF8.GetBytes(header[BEARER_PREFIX.Length..].Trim());
        return _tokens.Any(token => CryptographicOperations.FixedTimeEquals(presented, token));
    }
}
