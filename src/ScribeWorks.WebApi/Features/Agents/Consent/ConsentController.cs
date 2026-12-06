using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Agents.Consent.Views;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Agents.Consent;

// The consent page's API (C2). It stays under /api so the default policy applies to the decision; reading is anonymous and
// answers for whoever is signed in, if anyone.
[Route("api/oauth/consent/{requestId}")]
public class ConsentController(IConsentService consent) : ApiControllerBase
{
    [HttpGet]
    [AllowAnonymous]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [ProducesResponseType<ConsentView>(StatusCodes.Status200OK)]
    public Task<ConsentView> Get(string requestId) => consent.GetAsync(requestId);

    [HttpPost]
    [ProducesResponseType<ConsentDecisionView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status409Conflict)]
    public Task<ConsentDecisionView> Decide(string requestId, ConsentDecisionRequest decision) => consent.DecideAsync(requestId, decision);
}
