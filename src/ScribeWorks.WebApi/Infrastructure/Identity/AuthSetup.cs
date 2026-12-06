using System.Net.Mime;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Live;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;
using ScribeWorks.WebApi.Infrastructure.Identity.Google;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Infrastructure.Identity;

// How people sign in: Program.cs calls these two hooks, and everything about authentication lives here. The web has a
// cookie session; a phone sends a device bearer; the default scheme is a selector that sends a request presenting a device
// bearer (an Authorization bearer header, or the access_token query on /hubs only; see DeviceBearer) to the device scheme,
// a request outside the pass-through paths to the proxy scheme when proxy sign-in is on, and every other one to the cookie
// (SchemeSelector; a request to /mcp goes to the agent bearer scheme before any of that), so every policy treats a phone exactly as the same person's cookie. Every endpoint needs an approved person unless it is marked AllowAnonymous or
// names another policy: SignedIn admits a pending person too, and Admin only an admin.
public static class AuthSetup
{
    public const string NOT_SIGNED_IN = "not_signed_in";

    public const string NOT_ALLOWED = "not_allowed";

    public const string SESSION_COOKIE = "scribeworks-session";

    private static readonly TimeSpan SESSION_LIFETIME = TimeSpan.FromDays(14);

    public static IServiceCollection AddScribeWorksAuth(this IServiceCollection services)
    {
        services.AddHttpContextAccessor();
        services.AddScribeWorksDataProtection();
        var authentication = services.AddAuthentication(options =>
            {
                options.DefaultScheme = DeviceBearer.SELECTOR_SCHEME;
                // Sign-in and sign-out act on the cookie, whatever the request carries.
                options.DefaultSignInScheme = CookieAuthenticationDefaults.AuthenticationScheme;
                options.DefaultSignOutScheme = CookieAuthenticationDefaults.AuthenticationScheme;
            })
            .AddPolicyScheme(DeviceBearer.SELECTOR_SCHEME, DeviceBearer.SELECTOR_SCHEME, options => options.ForwardDefaultSelector = SchemeSelector.Select)
            .AddScheme<AuthenticationSchemeOptions, DeviceBearerHandler>(DeviceBearer.SCHEME, _ => { })
            .AddScheme<AuthenticationSchemeOptions, ProxySignInHandler>(ProxySignInHandler.SCHEME, options =>
            {
                // Challenge, forbid, sign-in and sign-out stay the cookie's.
                options.ForwardChallenge = CookieAuthenticationDefaults.AuthenticationScheme;
                options.ForwardForbid = CookieAuthenticationDefaults.AuthenticationScheme;
                options.ForwardSignIn = CookieAuthenticationDefaults.AuthenticationScheme;
                options.ForwardSignOut = CookieAuthenticationDefaults.AuthenticationScheme;
            })
            .AddCookie(CookieAuthenticationDefaults.AuthenticationScheme, options =>
            {
                options.Cookie.Name = SESSION_COOKIE;
                options.Cookie.HttpOnly = true;
                options.Cookie.SameSite = SameSiteMode.Lax;
                options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
                options.ExpireTimeSpan = SESSION_LIFETIME;
                options.SlidingExpiration = true;
                // The SPA owns the sign-in page, so the API never redirects: signed out is a 401 and the client sends the
                // person to sign in.
                options.Events.OnRedirectToLogin = context => WriteErrorAsync(context.Response, StatusCodes.Status401Unauthorized, NOT_SIGNED_IN);
                options.Events.OnRedirectToAccessDenied = context => WriteErrorAsync(context.Response, StatusCodes.Status403Forbidden, NOT_ALLOWED);
                options.Events.OnValidatePrincipal = FollowCurrentAccessAsync;
            });
        GoogleSignInSetup.Configure(authentication);
        // The fallback (no authorization metadata) and the default (a bare [Authorize]) are both the approved gate, so no
        // endpoint lets a pending person in by forgetting a policy. GateResultHandler writes the 403 bodies.
        var approvedPerson = new AuthorizationPolicyBuilder().RequireAuthenticatedUser().AddRequirements(new ApprovedRequirement()).Build();
        services.AddAuthorizationBuilder()
            .SetFallbackPolicy(approvedPerson)
            .SetDefaultPolicy(approvedPerson)
            .AddPolicy(SignedInPolicy.NAME, policy => policy.RequireAuthenticatedUser())
            .AddPolicy(AdminPolicy.NAME, policy => policy.RequireAuthenticatedUser().AddRequirements(new ApprovedRequirement(), new AdminRequirement()))
            .AddPolicy(LiveHubPolicy.NAME, policy => policy.RequireAuthenticatedUser().AddRequirements(new NotRejectedRequirement()));
        return services;
    }

    public static WebApplication UseScribeWorksAuth(this WebApplication app)
    {
        app.UseAuthentication();
        app.UseAuthorization();
        return app;
    }

    // A cookie session follows the person's current access on every request: one read by id. A person who no longer exists
    // is signed out; otherwise the principal is rebuilt from the stored user, so an approval applies on the next request.
    private static async Task FollowCurrentAccessAsync(CookieValidatePrincipalContext context)
    {
        var user = Guid.TryParse(context.Principal?.FindFirst(ScribeWorksClaims.USER_ID)?.Value, out var id)
            ? await context.HttpContext.RequestServices.GetRequiredService<IUserAccounts>().FindAsync(id)
            : null;
        if (user == null)
        {
            context.RejectPrincipal();
            await context.HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            return;
        }
        context.ReplacePrincipal(SessionPrincipal.For(user, CookieAuthenticationDefaults.AuthenticationScheme));
    }

    private static Task WriteErrorAsync(HttpResponse response, int status, string error)
    {
        response.StatusCode = status;
        response.ContentType = MediaTypeNames.Application.Json;
        return response.WriteAsJsonAsync(new ErrorResponse(error));
    }
}
