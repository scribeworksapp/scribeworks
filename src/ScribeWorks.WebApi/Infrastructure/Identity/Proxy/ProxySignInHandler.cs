using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Extensions.Options;

#pragma warning disable S1135 // a stub that says what replaces it
namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// The authenticate scheme the selector picks when proxy sign-in is on and the path is not pass-through. Challenge, forbid,
// sign-in and sign-out stay the cookie's (forwarded in AuthSetup).
// TODO: a stub that returns the cookie's result; the proxy sign-in handler replaces it with reading the proxy's identity.
public sealed class ProxySignInHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SCHEME = "ProxySignIn";

    protected override Task<AuthenticateResult> HandleAuthenticateAsync() => Context.AuthenticateAsync(CookieAuthenticationDefaults.AuthenticationScheme);
}
