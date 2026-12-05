using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Google;

// The sign-in page's one request. Anonymous: whoever is on /sign-in is signed out.
[Route("api/auth/options")]
public class AuthOptionsController(GoogleSignInSettings google) : ApiControllerBase
{
    [AllowAnonymous]
    [HttpGet]
    [ProducesResponseType<AuthOptionsView>(StatusCodes.Status200OK)]
    public AuthOptionsView Get() => new(google.IsConfigured);
}
