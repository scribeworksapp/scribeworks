using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Live.Access;

// Contract L3's origin rule: another site's page can't open /hubs with a person's cookie. A request under /hubs (negotiate,
// the WebSocket upgrade, and every SSE or long-polling request) whose Origin header is not ScribeWorks' own answers 403
// { "error": "cross_site" }. ScribeWorks' own origin is SCRIBEWORKS_PUBLIC_URL's, read on each request, or the request's own
// scheme and host when that is unset. A request with no Origin is not a browser on another site, so it passes.
//
// A device-bearer request (the Authorization header, or the access_token query) that carries no session cookie passes
// whatever its Origin: React Native sends an Origin of its own, and another site can't make a browser send the phone's
// secret. One that carries the session cookie as well is checked like any other.
//
// It runs before authentication, so a refused request costs no session read.
public sealed class HubOriginGuard(RequestDelegate next, IConfiguration configuration)
{
    public const string CROSS_SITE = "cross_site";

    private static readonly PathString HUBS_PREFIX = new("/hubs");

    // AG0003 is about passing the whole HttpContext into helpers; a middleware's InvokeAsync is the framework's shape.
#pragma warning disable AG0003
    public async Task InvokeAsync(HttpContext context)
#pragma warning restore AG0003
    {
        var request = context.Request;
        if (request.Path.StartsWithSegments(HUBS_PREFIX, StringComparison.OrdinalIgnoreCase)
            && !IsCookielessDeviceBearer(request)
            && HubOrigin.IsForeign(request, configuration[DeviceSignIn.PUBLIC_URL_SETTING]))
        {
            context.Response.StatusCode = StatusCodes.Status403Forbidden;
            await context.Response.WriteAsJsonAsync(new ErrorResponse(CROSS_SITE), context.RequestAborted);
            return;
        }
        await next(context);
    }

    private static bool IsCookielessDeviceBearer(HttpRequest request)
        => DeviceBearer.IsPresentedOn(request) && !request.Cookies.ContainsKey(AuthSetup.SESSION_COOKIE);
}
