using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Accounts.SignUp;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Infrastructure.Identity.Google;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Features.Setup;

// K6 (D14): the AI provider step shows while the server has no provider at all (one with no task counts) and the environment
// sets none; Who can join shows while sign-in is Google, the environment doesn't set both parts of sign-up and no admin has saved
// it. Who can join never looks at the AI provider, so saving the provider doesn't drop it.
[RegisterPerRequest(For = typeof(IAdminSetup))]
public sealed class AdminSetupService(IProviderStore providers, GoogleSignInSettings google, ProxySignInSettings proxy, SignUpSettings signUp) : IAdminSetup
{
    public const string CONFIGURED = "configured";

    public const string ENVIRONMENT = "environment";

    public const string NOT_GOOGLE = "not_google";

    public async Task<AdminSetupView> GetAsync(CancellationToken cancellationToken)
    {
        var all = await providers.ListAsync(cancellationToken);
        return new AdminSetupView(AiProviderStep(all), await WhoCanJoinStepAsync());
    }

    private static AiProviderStepView AiProviderStep(IReadOnlyList<ProviderRecord> all)
    {
        if (all.Count == 0)
        {
            return new AiProviderStepView(true, null, null);
        }
        return new AiProviderStepView(false, all.Any(p => p.LockedByEnvironment) ? ENVIRONMENT : CONFIGURED, all[0].Name);
    }

    private async Task<WhoCanJoinStepView> WhoCanJoinStepAsync()
    {
        if (proxy.IsConfigured || !google.IsConfigured)
        {
            return new WhoCanJoinStepView(false, NOT_GOOGLE);
        }
        var state = await signUp.GetAsync();
        if (state.ModeLocked && state.DomainsLocked)
        {
            return new WhoCanJoinStepView(false, ENVIRONMENT);
        }
        return state.Saved ? new WhoCanJoinStepView(false, CONFIGURED) : new WhoCanJoinStepView(true, null);
    }
}
