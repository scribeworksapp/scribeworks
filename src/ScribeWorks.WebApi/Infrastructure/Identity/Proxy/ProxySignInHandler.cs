using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Extensions.Options;
using ScribeWorks.WebApi.Features.Accounts;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// The authenticate scheme the selector picks when proxy sign-in is on and the path is not pass-through (C5, C9). The proxy's
// person is adopted by email and signed in with the ordinary session cookie; a different person than the cookie's replaces it
// (S19). Challenge, forbid, sign-in and sign-out stay the cookie's (forwarded in AuthSetup). Document GETs are never
// redirected: the SPA reads the refusal from /api/auth/options. Nothing logged here holds an email or a header value.
public sealed class ProxySignInHandler(
    IOptionsMonitor<AuthenticationSchemeOptions> options,
    ILoggerFactory logger,
    UrlEncoder encoder,
    IProxyIdentityReader reader,
    IUserAccounts accounts)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SCHEME = "ProxySignIn";

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var identity = (await reader.ReadAsync(Request, Context.RequestAborted)).Identity;
        var cookie = await Context.AuthenticateAsync(CookieAuthenticationDefaults.AuthenticationScheme);
        if (identity == null)
        {
            if (!cookie.Succeeded)
            {
                ProxyRefusal.Set(Context, ProxyRefusal.Reason.NoIdentity);
            }
            return cookie.Succeeded ? cookie : AuthenticateResult.NoResult();
        }
        var email = identity.Email.Trim().ToLowerInvariant();
        if (cookie.Succeeded && string.Equals(cookie.Principal?.FindFirstValue(ScribeWorksClaims.EMAIL), email, StringComparison.OrdinalIgnoreCase))
        {
            return cookie;
        }
        var outcome = await accounts.SignInThroughProxyAsync(email, identity.Name);
        if (outcome.Result != SignInResult.SignedIn || outcome.User == null)
        {
            Logger.LogInformation("Proxy sign-in refused: the account is disabled");
            ProxyRefusal.Set(Context, ProxyRefusal.Reason.AccountDisabled);
            if (cookie.Succeeded)
            {
                await Context.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
            }
            return AuthenticateResult.NoResult();
        }
        var principal = SessionPrincipal.For(outcome.User, CookieAuthenticationDefaults.AuthenticationScheme);
        await Context.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, principal);
        return AuthenticateResult.Success(new AuthenticationTicket(principal, Scheme.Name));
    }
}
