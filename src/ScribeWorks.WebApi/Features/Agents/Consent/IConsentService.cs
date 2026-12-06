using ScribeWorks.WebApi.Features.Agents.Consent.Views;

namespace ScribeWorks.WebApi.Features.Agents.Consent;

// The consent screen's data and decision (C2). An expired, used or unknown request throws NotFoundException("consent_gone") from
// DecideAsync (GetAsync answers state gone); the server switch off throws ConflictException("agents_off") from DecideAsync.
public interface IConsentService
{
    Task<ConsentView> GetAsync(string requestId);

    Task<ConsentDecisionView> DecideAsync(string requestId, ConsentDecisionRequest decision);
}
