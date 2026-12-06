using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Agents.Consent.Views;

namespace ScribeWorks.WebApi.Features.Agents.Consent.Stubs;

// consent-ready.json's data for every request and a decision that redirects to claude.ai, with no state.
#pragma warning disable S1135
// TODO: replaced by the real service
#pragma warning restore S1135
[RegisterPerRequest(For = typeof(IConsentService))]
public sealed class FakeConsentService : IConsentService
{
    private const string ALLOWED = "https://claude.ai/callback?code=abc123&state=xyz";
    private const string DENIED = "https://claude.ai/callback?error=access_denied&state=xyz";

    public Task<ConsentView> GetAsync(string requestId) => Task.FromResult(new ConsentView(
        ConsentState.Ready,
        "Claude",
        "claude.ai",
        "claude.ai",
        RenameRequested: true,
        SignInUrl: null,
        new SignedInAsView("Mira Okafor", "mira@example.com", null),
        DeniedUrl: null));

    public Task<ConsentDecisionView> DecideAsync(string requestId, ConsentDecisionRequest decision) => Task.FromResult(new ConsentDecisionView(
        decision.Allow ? ALLOWED : DENIED));
}
