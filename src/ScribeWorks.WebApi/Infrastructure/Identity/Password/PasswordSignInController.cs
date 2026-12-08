using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Agents.OAuth.Token;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Password;

// POST /api/auth/password { email, password, returnTo }: the review account's sign-in (PasswordSignIn). Anonymous,
// rate-limited, never cached, and JSON only (a cross-site form can't send it). On success it starts the same session
// cookie as Google sign-in and answers where to go next.
[Route("api/auth/password")]
public class PasswordSignInController(PasswordSignIn signIn) : ApiControllerBase
{
    [HttpPost]
    [AllowAnonymous]
    [NoStore]
    [Consumes("application/json")]
    [ProducesResponseType<PasswordSignInView>(StatusCodes.Status200OK)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status401Unauthorized)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status429TooManyRequests)]
    public Task<SessionSignInResult> Post(PasswordSignInRequest request) => signIn.SignInAsync(request, HttpContext.Connection.RemoteIpAddress);
}
