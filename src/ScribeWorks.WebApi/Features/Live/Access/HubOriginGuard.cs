using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Live.Access;

// Contract L3's origin rule: another site's page can't open /hubs with a person's cookie. A request under /hubs (negotiate,
// the WebSocket upgrade, and every SSE or long-polling request) whose Origin header is not ScribeWorks' own answers 403
// { "error": "cross_site" }. ScribeWorks' own origin is SCRIBEWORKS_PUBLIC_URL's, read on each request, or the request's own
// scheme and host when that is unset. SCRIBEWORKS_EXTRA_PUBLIC_URLS are further origins of this same server. A request
// with no Origin is not a browser on another site, so it passes.
//
// A device-bearer request (the Authorization header, or the access_token query) that carries no session cookie passes
// whatever its Origin: React Native sends an Origin of its own, and another site can't make a browser send the phone's
// secret. One that carries the session cookie as well is checked like any other.
//
// A SCRIBEWORKS_PUBLIC_URL that is not an absolute http(s) URL fails closed: every browser connection is refused. That is
// logged as a warning once per value, so a misconfigured server says why the web app has no live updates.
//
// It runs before authentication, so a refused request costs no session read.
public sealed class HubOriginGuard(RequestDelegate next, IConfiguration configuration, ILogger<HubOriginGuard> logger)
{
    public const string CROSS_SITE = "cross_site";

    private static readonly PathString HUBS_PREFIX = new("/hubs");

    // The unusable public URL last warned about: the middleware is one instance for the app's lifetime.
    private string? _warnedPublicUrl;

    // AG0003 is about passing the whole HttpContext into helpers; a middleware's InvokeAsync is the framework's shape.
#pragma warning disable AG0003
    public async Task InvokeAsync(HttpContext context)
#pragma warning restore AG0003
    {
        var request = context.Request;
        if (request.Path.StartsWithSegments(HUBS_PREFIX, StringComparison.OrdinalIgnoreCase)
            && !IsCookielessDeviceBearer(request)
            && IsForeign(request))
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            await context.Response.WriteAsJsonAsync(new ErrorResponse(CROSS_SITE), context.RequestAborted);
            return;
        }
        await next(context);
    }

    private bool IsForeign(HttpRequest request)
    {
        var publicUrl = configuration[DeviceSignIn.PUBLIC_URL_SETTING];
        if (!HubOrigin.IsUsablePublicUrl(publicUrl) && Interlocked.Exchange(ref _warnedPublicUrl, publicUrl) != publicUrl)
        {
            logger.LogWarning(
                "{Setting} ({PublicUrl}) is not an absolute http(s) URL, so every browser connection to /hubs is refused as cross-site",
                DeviceSignIn.PUBLIC_URL_SETTING,
                publicUrl);
        }
        return HubOrigin.IsForeign(request, publicUrl, PublicOrigins.Extra(configuration));
    }

    private static bool IsCookielessDeviceBearer(HttpRequest request)
        => DeviceBearer.IsPresentedOn(request) && !request.Cookies.ContainsKey(AuthSetup.SESSION_COOKIE);
}
