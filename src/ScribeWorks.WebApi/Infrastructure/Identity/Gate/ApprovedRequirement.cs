using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using ScribeWorks.WebApi.Features.Accounts;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Gate;

// A person whose state is Approved. The default and fallback policies carry it, so a pending person gets 403
// pending_approval and a rejected one 403 rejected everywhere except the SignedIn policy's routes. It handles itself, so
// it needs no registration.
public sealed class ApprovedRequirement : AuthorizationHandler<ApprovedRequirement>, IGateRequirement
{
    public const string PENDING = "pending_approval";

    public const string REJECTED = "rejected";

    public string ErrorFor(ClaimsPrincipal user)
        => user.FindFirstValue(ScribeWorksClaims.STATE) == nameof(UserState.Rejected) ? REJECTED : PENDING;

    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, ApprovedRequirement requirement)
    {
        if (context.User.FindFirstValue(ScribeWorksClaims.STATE) == nameof(UserState.Approved))
        {
            context.Succeed(requirement);
        }
        return Task.CompletedTask;
    }
}
