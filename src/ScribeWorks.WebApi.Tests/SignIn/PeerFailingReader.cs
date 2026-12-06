using Microsoft.AspNetCore.Http;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Tests.SignIn;

// A header reader double that fails the peer check, as the real one does for an untrusted address.
public sealed class PeerFailingReader : IProxyHeaderReader
{
    public Task<ProxyRead> ReadAsync(HttpRequest request, CancellationToken ct) => Task.FromResult(new ProxyRead(
        null,
        [
            new ProxyCheck("peer", ProxyCheckOutcome.Failed, "172.18.0.1 · not in 10.0.4.0/24"),
            new ProxyCheck("header", ProxyCheckOutcome.NotChecked, "X-Auth-Request-Email · present, ignored"),
            new ProxyCheck("email", ProxyCheckOutcome.NotChecked, "Not checked"),
        ]));
}
