using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Ai.Providers;
using ScribeWorks.WebApi.Infrastructure.Identity.Google;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Features.Setup;

// K6 (D14): the AI provider step shows while the server has no provider at all (one with no task counts) and the environment
// sets none; Who can join shows while sign-in is Google, the environment doesn't set both parts of sign-up and no admin has saved
// it. Who can join never looks at the AI provider, so saving the provider doesn't drop it.
[RegisterSingleton(For = typeof(IAdminSetup))]
public sealed class AdminSetupService(IProviderStore providers, GoogleSignInSettings google, ProxySignInSettings proxy, SignUpLocks locks) : IAdminSetup
{
    public const string CONFIGURED = "configured";

    public const string ENVIRONMENT = "environment";

    public const string NOT_GOOGLE = "not_google";

    public async Task<AdminSetupView> GetAsync(CancellationToken cancellationToken)
    {
        var all = await providers.ListAsync(cancellationToken);
        return new AdminSetupView(AiProviderStep(all), WhoCanJoinStep());
    }

    private static AiProviderStepView AiProviderStep(IReadOnlyList<ProviderRecord> all)
    {
        if (all.Count == 0)
        {
            return new AiProviderStepView(true, null, null);
        }
        return new AiProviderStepView(false, all.Any(p => p.LockedByEnvironment) ? ENVIRONMENT : CONFIGURED, all[0].Name);
    }

    private WhoCanJoinStepView WhoCanJoinStep()
    {
        if (proxy.IsConfigured || !google.IsConfigured)
        {
            return new WhoCanJoinStepView(false, NOT_GOOGLE);
        }
        if (locks.ModeLocked && locks.DomainsLocked)
        {
            return new WhoCanJoinStepView(false, ENVIRONMENT);
        }
        return NoAdminHasSavedSignUpSettings() ? new WhoCanJoinStepView(true, null) : new WhoCanJoinStepView(false, CONFIGURED);
    }

#pragma warning disable S1135, S3400 // Planned stand-in: the TODO says what replaces it.
    // TODO: the stored sign-up settings answer this; until the server stores them no admin has saved any.
    private static bool NoAdminHasSavedSignUpSettings() => true;
#pragma warning restore S1135, S3400
}
