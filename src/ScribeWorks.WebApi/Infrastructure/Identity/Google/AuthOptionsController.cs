using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Accounts.SignUp;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Google;

// The sign-in page's one request. Anonymous: whoever is on /sign-in is signed out.
[Route("api/auth/options")]
public class AuthOptionsController(GoogleSignInSettings google, SignUpSettings signUp, ProxySignInSettings proxy) : ApiControllerBase
{
    [AllowAnonymous]
    [HttpGet]
    [ProducesResponseType<AuthOptionsView>(StatusCodes.Status200OK)]
    public AuthOptionsView Get() => new(
        google.IsConfigured,
        signUp.Mode,
        signUp.AllowedDomains,
        ModeName(),
        proxy.IsConfigured ? new ProxyOptionsView(proxy.Name, proxy.SignOutUrl, RefusedName(ProxyRefusal.Get(HttpContext))) : null);

    private string ModeName()
    {
        if (proxy.IsConfigured)
        {
            return "proxy";
        }
        return google.IsConfigured ? "google" : "off";
    }

    private static string? RefusedName(ProxyRefusal.Reason? reason) => reason switch
    {
        ProxyRefusal.Reason.NoIdentity => "no_identity",
        ProxyRefusal.Reason.AccountDisabled => "account_disabled",
        _ => null,
    };
}
