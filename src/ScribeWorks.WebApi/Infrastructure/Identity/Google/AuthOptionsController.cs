using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Accounts.SignUp;
using ScribeWorks.WebApi.Infrastructure.Identity.Password;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Google;

// The sign-in page's one request. Anonymous: whoever is on /sign-in is signed out.
[Route("api/auth/options")]
public class AuthOptionsController(GoogleSignInSettings google, SignUpSettings signUp, ProxySignInSettings proxy, TestAccountSettings testAccount)
    : ApiControllerBase
{
    [AllowAnonymous]
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet]
    [ProducesResponseType<AuthOptionsView>(StatusCodes.Status200OK)]
    public async Task<AuthOptionsView> Get() => OptionsOf(await signUp.GetAsync());

    private AuthOptionsView OptionsOf(SignUpState state) => new(
        google.IsConfigured,
        state.Mode,
        state.AllowedDomains,
        ModeName(),
        proxy.IsConfigured ? new ProxyOptionsView(proxy.Name, proxy.SignOutUrl, RefusedName(ProxyRefusal.Get(HttpContext))) : null,
        testAccount.IsConfigured && !proxy.IsConfigured);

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
