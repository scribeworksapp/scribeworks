using ScribeWorks.WebApi.Features.Agents.Consent;
using ScribeWorks.WebApi.Features.Agents.Consent.Views;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Agents.Contracts.Doubles;

// IConsentService answering with the goldens. The request id picks the state to read ("ready", "signIn", "waiting", "agentsOff",
// "gone"; anything else is ready) and the decision to make: "gone" is a consent_gone, "off" is agents_off, any other id is allowed.
public sealed class GoldenConsentService : IConsentService
{
    public Task<ConsentView> GetAsync(string requestId) => Task.FromResult(GoldenJson.Read<ConsentView>(requestId switch
    {
        "signIn" => "agents/consent-sign-in.json",
        "waiting" => "agents/consent-waiting.json",
        "agentsOff" => "agents/consent-agents-off.json",
        "gone" => "agents/consent-gone.json",
        _ => "agents/consent-ready.json",
    }));

    public Task<ConsentDecisionView> DecideAsync(string requestId, ConsentDecisionRequest decision) => requestId switch
    {
        "gone" => throw new NotFoundException("consent_gone"),
        "off" => throw new ConflictException("agents_off"),
        _ => Task.FromResult(GoldenJson.Read<ConsentDecisionView>("agents/consent-decision.json")),
    };
}
