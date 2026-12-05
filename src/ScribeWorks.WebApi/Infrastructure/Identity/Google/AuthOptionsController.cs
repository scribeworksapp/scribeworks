using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Features.Accounts.SignUp;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Google;

// The sign-in page's one request. Anonymous: whoever is on /sign-in is signed out.
[Route("api/auth/options")]
public class AuthOptionsController(GoogleSignInSettings google, SignUpSettings signUp) : ApiControllerBase
{
    [AllowAnonymous]
    [HttpGet]
    [ProducesResponseType<AuthOptionsView>(StatusCodes.Status200OK)]
    public AuthOptionsView Get() => new(google.IsConfigured, signUp.Mode, signUp.AllowedDomains);
}
