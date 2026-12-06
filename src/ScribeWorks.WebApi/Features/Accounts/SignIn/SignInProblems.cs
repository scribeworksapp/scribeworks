using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Features.Accounts.SignIn;

// W16's sentence for the first failed check: what happened, and the setting to change.
public static class SignInProblems
{
    public const string NOT_A_PROXY_TITLE = "This server doesn't use an identity proxy.";

    public static SignInProblemView NotAProxy()
        => new(NOT_A_PROXY_TITLE, "People sign in with Google, or there is no sign-in yet. Nothing here is read from a proxy.");

    public static SignInProblemView For(ProxyCheck failed, ProxySignInSettings settings)
    {
        var tokenMode = settings.Mode == ProxySignInMode.Token;
        var header = tokenMode ? settings.TokenHeader : settings.EmailHeader;
        return failed.Name switch
        {
            "peer" => new(
                "The email header came from an address that isn't trusted",
                $"ScribeWorks ignored it. Add the proxy's address to {TrustedProxiesSetup.CONFIG_KEY}, or stop other machines reaching ScribeWorks directly."),
            "header" => new(
                $"No sign-in arrived from {settings.Name}",
                $"The proxy isn't sending {header}. Check its configuration and that this page isn't on its pass-through list."),
            "signature" => new(
                "The token's signature didn't check out",
                $"ScribeWorks couldn't verify the token against the proxy's keys. Check {ProxySignInSettings.ISSUER_KEY} and {ProxySignInSettings.JWKS_URL_KEY}, and that the proxy signs with that issuer's keys."),
            "issuer_audience" => new(
                "The token is for a different issuer or audience",
                $"Check that {ProxySignInSettings.ISSUER_KEY} and {ProxySignInSettings.AUDIENCE_KEY} match what the proxy puts in the token."),
            "expiry" => new(
                "The token has expired",
                "Check that the clocks on the proxy and on this server agree, and that the proxy sends a fresh token on every request."),
            "email" => new(
                "The sign-in has no email",
                tokenMode
                    ? $"Check that {ProxySignInSettings.EMAIL_CLAIM_KEY} names a claim the token carries."
                    : $"Check that the proxy sets {header} to the person's email address."),
            _ => new($"{failed.Name} failed", failed.Detail),
        };
    }
}
