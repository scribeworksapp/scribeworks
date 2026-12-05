using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Tests.Auth;

// The test-only "Test" scheme: the X-Test-User header names a person by email, who is provisioned through
// IUserAccounts.SignInAsync (the production path) and signed in with the same claims as any other scheme.
public sealed class TestAuthHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SCHEME = "Test";

    public const string HEADER = "X-Test-User";

    // A photo for everyone, so a signed-in /api/me has the shape of the golden file.
    public static string PhotoUrlOf(string email) => $"https://photos.example.test/{email.Split('@')[0]}.png";

    protected override async Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        var email = Request.Headers[HEADER].ToString();
        if (string.IsNullOrEmpty(email))
        {
            return AuthenticateResult.NoResult();
        }
        var user = await Context.RequestServices.GetRequiredService<IUserAccounts>().SignInAsync(email, email.Split('@')[0], PhotoUrlOf(email));
        return AuthenticateResult.Success(new AuthenticationTicket(SessionPrincipal.For(user, SCHEME), SCHEME));
    }
}
