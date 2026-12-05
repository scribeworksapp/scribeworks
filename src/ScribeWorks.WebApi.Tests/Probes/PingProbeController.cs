using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Probes;

// Test-only route registered as an application part from TestAppFactory. The token-auth tests use it as a guarded /api route.
[Route("api/probes")]
public class PingProbeController : ApiControllerBase
{
    [HttpGet("ping")]
    public OkResult Ping() => Ok();
}
