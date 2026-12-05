using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Probes;

// Test-only route registered as an application part from TestAppFactory. The policy tests use it as a route under the default (approved) gate.
[Route("api/probes")]
public class PingProbeController : ApiControllerBase
{
    [HttpGet("ping")]
    public OkResult Ping() => Ok();
}
