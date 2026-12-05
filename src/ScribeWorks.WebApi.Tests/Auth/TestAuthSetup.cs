using Microsoft.AspNetCore.Authentication;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Tests.Auth;

public static class TestAuthSetup
{
    // Registers the Test scheme and makes the app's selector send a request with the X-Test-User header to it. Every other
    // request keeps the production routing, so an anonymous call is still a real 401.
    public static void AddTestScheme(this IServiceCollection services)
    {
        services.AddAuthentication().AddScheme<AuthenticationSchemeOptions, TestAuthHandler>(TestAuthHandler.SCHEME, _ => { });
        services.PostConfigure<PolicySchemeOptions>(DeviceBearer.SELECTOR_SCHEME, options =>
        {
            var production = options.ForwardDefaultSelector!;
            options.ForwardDefaultSelector = context => context.Request.Headers.ContainsKey(TestAuthHandler.HEADER)
                ? TestAuthHandler.SCHEME
                : production(context);
        });
    }
}
