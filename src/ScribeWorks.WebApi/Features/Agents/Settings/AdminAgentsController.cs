using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Agents.Settings.Views;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Agents.Settings;

// The server-wide switch for agent access (C3). Admins only.
[Route("api/admin/agents")]
[Authorize(Policy = AdminPolicy.NAME)]
public class AdminAgentsController(IAgentsPage page) : ApiControllerBase
{
    [HttpPut]
    [ProducesResponseType<AgentsPageView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status400BadRequest)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AgentsPageView> Set(SetAgentsEnabledRequest request) => page.SetEnabledAsync(request.Enabled);
}
