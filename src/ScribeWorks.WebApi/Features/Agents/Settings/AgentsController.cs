using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Agents.Settings.Views;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Features.Agents.Settings;

// Settings › Agents (C3): the caller's connected agents, revoking one, and their own activity log. An approved person, by cookie
// or the phone's device bearer.
[Route("api/agents")]
public class AgentsController(IAgentsPage page) : ApiControllerBase
{
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet]
    [ProducesResponseType<AgentsPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public Task<AgentsPageView> Get() => page.GetAsync();

    [HttpDelete("{id:guid}")]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status404NotFound)]
    public Task<NoContentResult> Revoke(Guid id) => NoContentAfter(page.RevokeAsync(id));

    [HttpGet("activity")]
    [ProducesResponseType<ActivityPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public Task<ActivityPageView> Activity(Guid? agent, string? before) => page.ActivityAsync(agent, before);
}
