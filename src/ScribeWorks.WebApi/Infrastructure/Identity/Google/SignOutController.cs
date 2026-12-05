using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure.Identity.Gate;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Google;

// POST /api/auth/sign-out: ends the cookie session. SignedInPolicy, so a pending person can sign out too.
[Route("api/auth/sign-out")]
public class SignOutController : ApiControllerBase
{
    [HttpPost]
    [Authorize(Policy = SignedInPolicy.NAME)]
    [ProducesResponseType(StatusCodes.Status204NoContent)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    public Task<NoContentResult> Post() => NoContentAfter(HttpContext.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme));
}
