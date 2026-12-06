using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Tests.Probes;

// Test-only route registered as an application part from TestAppFactory. Shows the address the request was counted against
// after forwarded headers ran, and the raw peer captured before them.
[Route("api/probes")]
[AllowAnonymous]
public class RemoteAddressProbeController : ApiControllerBase
{
    [HttpGet("remote-address")]
    public RemoteAddressProbe RemoteAddress() => new(
        HttpContext.Connection.RemoteIpAddress?.ToString(),
        HttpContext.Features.Get<IProxyPeer>()?.RemoteAddress?.ToString());

    public sealed record RemoteAddressProbe(string? Remote, string? Peer);
}
