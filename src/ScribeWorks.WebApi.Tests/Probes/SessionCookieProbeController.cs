using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Probes;

// Test-only route registered as an application part from TestAppFactory. Signs the X-Test-User person in with a real
// session cookie, the way the Google callback does, so a test can carry that cookie to another host.
[Route("api/probes")]
public class SessionCookieProbeController : ApiControllerBase
{
    [HttpPost("session-cookie")]
    public async Task<OkResult> SessionCookie()
    {
        await HttpContext.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme, User);
        return Ok();
    }
}
