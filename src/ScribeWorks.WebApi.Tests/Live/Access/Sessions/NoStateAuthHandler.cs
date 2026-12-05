using System.Security.Claims;
using System.Text.Encodings.Web;
using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// A test scheme for a principal that no production scheme builds: a signed-in person (sub) with no state claim. A request
// with the X-Test-No-State header goes to it; every other request keeps the app's routing.
public sealed class NoStateAuthHandler(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
    : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
{
    public const string SCHEME = "TestNoState";

    public const string HEADER = "X-Test-No-State";

    public static void AddTo(IServiceCollection services)
    {
        services.AddAuthentication().AddScheme<AuthenticationSchemeOptions, NoStateAuthHandler>(SCHEME, _ => { });
        services.PostConfigure<PolicySchemeOptions>(DeviceBearer.SELECTOR_SCHEME, options =>
        {
            var app = options.ForwardDefaultSelector!;
            options.ForwardDefaultSelector = context => context.Request.Headers.ContainsKey(HEADER) ? SCHEME : app(context);
        });
    }

    protected override Task<AuthenticateResult> HandleAuthenticateAsync()
    {
        if (!Request.Headers.ContainsKey(HEADER))
        {
            return Task.FromResult(AuthenticateResult.NoResult());
        }
        var identity = new ClaimsIdentity([new Claim(ScribeWorksClaims.USER_ID, Guid.NewGuid().ToString())], SCHEME);
        return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), SCHEME)));
    }
}
