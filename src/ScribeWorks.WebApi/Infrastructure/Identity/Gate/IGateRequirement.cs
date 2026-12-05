using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Gate;

// A requirement of the approval gate that names the 403 body a signed-in caller gets when it fails.
// GateResultHandler writes the first failed one's error, in the policy's order.
public interface IGateRequirement : IAuthorizationRequirement
{
    string ErrorFor(ClaimsPrincipal user);
}
