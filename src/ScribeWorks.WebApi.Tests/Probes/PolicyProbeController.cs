using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Tests.Probes;

// Test-only routes, one per policy, plus the IUserAccounts changes an admin makes (no production route does that yet).
// ping (PingProbeController) carries no attribute, so it is the default gate.
[Route("api/probes")]
public class PolicyProbeController(IUserAccounts accounts, ICurrentUser currentUser) : ApiControllerBase
{
    [HttpGet("signed-in")]
    [Authorize(Policy = SignedInPolicy.NAME)]
    public OkResult SignedIn() => Ok();

    [HttpGet("whoami")]
    [Authorize(Policy = SignedInPolicy.NAME)]
    public OkObjectResult WhoAmI() => Ok(new { Id = currentUser.Id });

    [HttpGet("admin")]
    [Authorize(Policy = AdminPolicy.NAME)]
    public OkResult Admin() => Ok();

    [HttpPost("approve/{id:guid}")]
    [Authorize(Policy = AdminPolicy.NAME)]
    public Task<NoContentResult> Approve(Guid id) => NoContentAfter(accounts.ApproveAsync(id));

    [HttpPost("reject/{id:guid}")]
    [Authorize(Policy = AdminPolicy.NAME)]
    public Task<NoContentResult> Reject(Guid id) => NoContentAfter(accounts.RejectAsync(id));
}
