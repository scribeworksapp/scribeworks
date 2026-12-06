using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Agents.OAuth.Authorize;

// GET /oauth/authorize. Anonymous: the agent's browser may not be signed in yet, and the consent page deals with that.
// Answers are redirects, or a 400 page for an unknown client or redirect URI.
[AllowAnonymous]
[Route("oauth/authorize")]
public class OAuthAuthorizeController(AuthorizeHandler handler) : ApiControllerBase
{
    [HttpGet]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    [ProducesResponseType(StatusCodes.Status302Found)]
    [ProducesResponseType(StatusCodes.Status400BadRequest)]
    public Task<IActionResult> Authorize([FromQuery] AuthorizeQuery query) => handler.HandleAsync(query);
}
