using Microsoft.AspNetCore.Authentication;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Google;

// Google sign-in on the web: AuthSetup hands it the authentication builder once the Cookies scheme is registered.
public static class GoogleSignInSetup
{
    public static void Configure(AuthenticationBuilder authentication)
    {
#pragma warning disable S1135 // this TODO marks a seam that is meant to stay open for now
        // TODO: Google OpenID Connect challenge on the cookie scheme
#pragma warning restore S1135
        ArgumentNullException.ThrowIfNull(authentication);
    }
}
