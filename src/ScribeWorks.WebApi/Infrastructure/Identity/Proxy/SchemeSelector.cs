using Microsoft.AspNetCore.Authentication.Cookies;

#pragma warning disable AG0003 // the contract takes the whole HttpContext: the request and its Items are both read
namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// The default scheme's ForwardDefaultSelector, in order: an app request or a request presenting a device bearer goes to the
// device scheme; with proxy sign-in on and a path that isn't pass-through, to the proxy scheme; anything else to the cookie.
public static class SchemeSelector
{
    public static string Select(HttpContext context)
    {
        if (AppPath.IsAppRequest(context) || DeviceBearer.IsPresentedOn(context.Request))
        {
            return DeviceBearer.SCHEME;
        }
        var proxyOn = context.RequestServices.GetRequiredService<ProxySignInSettings>().IsConfigured;
        return proxyOn && !ProxyPassThroughPaths.IsPassThrough(context)
            ? ProxySignInHandler.SCHEME
            : CookieAuthenticationDefaults.AuthenticationScheme;
    }
}
