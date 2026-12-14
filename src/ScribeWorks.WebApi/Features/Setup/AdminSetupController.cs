using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Setup;

// The phone's two server steps (K6): which of them an admin is offered. Admins only; the phone reaches it as /api/app/admin/setup.
[Route("api/admin/setup")]
[Authorize(Policy = AdminPolicy.NAME)]
public class AdminSetupController(IAdminSetup setup) : ApiControllerBase
{
    [ApiExplorerSettings(GroupName = PhoneApi.GROUP)]
    [HttpGet]
    [ProducesResponseType<AdminSetupView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status403Forbidden)]
    public Task<AdminSetupView> Get(CancellationToken cancellationToken) => setup.GetAsync(cancellationToken);
}
