#pragma warning disable AG0003 // a middleware reads and rewrites the request, and authenticates the whole HttpContext
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authentication;
namespace ScribeWorks.WebApi.Infrastructure.Identity;

// The phone's own path (C6). /api/app/{rest} is served as /api/{rest}, and /api/app/hubs/{rest} as /hubs/{rest}: the path is
// rewritten here, before routing, so controllers, policies and the hub don't change. The request is marked first, and from
// then on only the phone's key counts: the middleware authenticates the DeviceBearer scheme itself and answers that scheme's
// own 401 (not_signed_in or session_ended) when the key is missing or invalid, so a junk bearer never reaches an
// [AllowAnonymous] endpoint. Two calls stay anonymous, matched by method and exact path: the code exchange and the auth options.
public sealed partial class AppPathMiddleware(RequestDelegate next, ILogger<AppPathMiddleware> logger)
{
    public const string VERSION_HEADER = "X-App-Version";

    private const string EXCHANGE_PATH = "/api/auth/device-sessions/exchange";

    private const string OPTIONS_PATH = "/api/auth/options";

    private static readonly PathString _prefix = new(AppPath.PREFIX);

    private static readonly PathString _hubsPrefix = new(AppPath.HUBS_PREFIX);

    public async Task InvokeAsync(HttpContext context)
    {
        var request = context.Request;
        if (!request.Path.StartsWithSegments(_prefix, StringComparison.OrdinalIgnoreCase, out var rest))
        {
            await next(context);
            return;
        }
        var isHub = request.Path.StartsWithSegments(_hubsPrefix, StringComparison.OrdinalIgnoreCase, out var hubRest);
        var remainder = isHub ? hubRest : rest;
        if (!remainder.HasValue || remainder.Value == "/")
        {
            context.Response.StatusCode = StatusCodes.Status404NotFound;
            await context.Response.WriteAsJsonAsync(new ErrorResponse("not_found"), context.RequestAborted);
            return;
        }
        AppPath.Mark(context);
        var version = VersionOf(request);
        if (version is not null)
        {
            using var scope = logger.BeginScope(new Dictionary<string, object> { ["AppVersion"] = version });
            logger.LogInformation("Phone request {Method} {Path} from app {AppVersion}", request.Method, request.Path.Value, version);
            await ServeAsync(context, isHub, remainder);
            return;
        }
        await ServeAsync(context, isHub, remainder);
    }

    // The header is text anyone can send: only one value that fits the K7 pattern is kept, anything else is ignored.
    private static string? VersionOf(HttpRequest request)
    {
        var values = request.Headers[VERSION_HEADER];
        return values.Count == 1 && values[0] is { } value && VersionPattern().IsMatch(value) ? value : null;
    }

    [GeneratedRegex(@"^[0-9]{1,4}\.[0-9]{1,4}\.[0-9]{1,6}\z", RegexOptions.CultureInvariant)]
    private static partial Regex VersionPattern();

    private async Task ServeAsync(HttpContext context, bool isHub, PathString remainder)
    {
        var request = context.Request;
        request.Path = (isHub ? new PathString("/hubs") : new PathString("/api")).Add(remainder);
        if (!IsAnonymousCall(request) && !await AuthenticatedByKeyAsync(context))
        {
            return;
        }
        await next(context);
    }

    private static bool IsAnonymousCall(HttpRequest request)
        => (HttpMethods.IsPost(request.Method) && request.Path.Equals(EXCHANGE_PATH, StringComparison.OrdinalIgnoreCase))
            || (HttpMethods.IsGet(request.Method) && request.Path.Equals(OPTIONS_PATH, StringComparison.OrdinalIgnoreCase));

    // The handler instance is the request's own for the scheme, so the challenge carries the refusal it just reached.
    private static async Task<bool> AuthenticatedByKeyAsync(HttpContext context)
    {
        var result = await context.AuthenticateAsync(DeviceBearer.SCHEME);
        if (result.Succeeded)
        {
            return true;
        }
        await context.ChallengeAsync(DeviceBearer.SCHEME);
        return false;
    }
}
