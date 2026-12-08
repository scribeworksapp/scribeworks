using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Password;

// With the review account on, makes sure its person exists and is approved before the server takes requests, through
// IUserAccounts like any other person. Runs after the migrations (Program.cs applies them before the host starts). A person
// an admin has rejected stays rejected, so rejecting the account turns it off without a restart. Behind a sign-in proxy
// there is no password sign-in (the proxy says who everyone is), so nothing is created.
[RegisterSingleton(For = typeof(IHostedService))]
public sealed class TestAccountStartup(
    TestAccountSettings settings,
    ProxySignInSettings proxy,
    IServiceScopeFactory scopes,
    ILogger<TestAccountStartup> logger) : IHostedService
{
    public const string DISPLAY_NAME = "App Review";

    public async Task StartAsync(CancellationToken cancellationToken)
    {
        if (settings.Email is not { } email)
        {
            return;
        }
        if (proxy.IsConfigured)
        {
            logger.LogWarning(
                "Password sign-in is off: {EmailKey} and {PasswordKey} are set, but proxy sign-in is on",
                TestAccountSettings.EMAIL_KEY,
                TestAccountSettings.PASSWORD_KEY);
            return;
        }
        using var scope = scopes.CreateScope();
        var user = await scope.ServiceProvider.GetRequiredService<IUserAccounts>().EnsureApprovedAsync(email, DISPLAY_NAME);
        logger.LogInformation("Password sign-in is on for the review account ({State})", user.State);
    }

    public Task StopAsync(CancellationToken cancellationToken) => Task.CompletedTask;
}
