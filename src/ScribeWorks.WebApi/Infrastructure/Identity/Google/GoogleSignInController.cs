using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Google;

// GET /api/auth/google?returnTo=<local path>: 302 to Google (anonymous; 503 while sign-in isn't set up). The sign-in page's
// button is a plain link here. Google comes back to GoogleSignInSetup.CALLBACK_PATH, which the handler answers, and the
// optional invite=<token> rides in the authentication properties to TicketReceived (C2). The person lands on returnTo, or home when it isn't a local path (ReturnTo).
[Route("api/auth/google")]
public class GoogleSignInController : ApiControllerBase
{
    [AllowAnonymous]
    [HttpGet]
    [RequiresGoogleSignIn]
    [ProducesResponseType(StatusCodes.Status302Found)]
    [ProducesResponseType<ErrorResponse>(StatusCodes.Status503ServiceUnavailable)]
    public IActionResult Start([FromQuery] string? returnTo, [FromQuery] string? invite)
        => Challenge(GoogleSignInEvents.PropertiesFor(ReturnTo.LocalOrHome(returnTo), invite), GoogleSignInSetup.SCHEME);
}
