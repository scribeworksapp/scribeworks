using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Gate;

// A person who is an admin. AdminPolicy puts it after ApprovedRequirement, so a pending person still hears
// pending_approval rather than this. It handles itself, so it needs no registration.
public sealed class AdminRequirement : AuthorizationHandler<AdminRequirement>, IGateRequirement
{
    public const string ERROR = "admins_only";

    public string ErrorFor(ClaimsPrincipal user) => ERROR;

    protected override Task HandleRequirementAsync(AuthorizationHandlerContext context, AdminRequirement requirement)
    {
        if (context.User.FindFirstValue(ScribeWorksClaims.IS_ADMIN) == SessionPrincipal.IS_ADMIN_VALUE)
        {
            context.Succeed(requirement);
        }
        return Task.CompletedTask;
    }
}
