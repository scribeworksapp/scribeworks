using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Features.Live;

// A person whose state is Approved or Pending, read from the state claim as the gate's other requirements read it. A rejected
// person, or a principal with no state claim, gets 403 rejected (GateResultHandler writes it). It handles itself, so it needs
// no registration.
public sealed class NotRejectedRequirement : AuthorizationHandler<NotRejectedRequirement>, IGateRequirement
{
    public string ErrorFor(ClaimsPrincipal user) => ApprovedRequirement.REJECTED;

    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, NotRejectedRequirement requirement)
    {
        if (context.User.FindFirstValue(ScribeWorksClaims.STATE) is nameof(UserState.Approved) or nameof(UserState.Pending))
        {
            context.Succeed(requirement);
        }
        return Task.CompletedTask;
    }
}
