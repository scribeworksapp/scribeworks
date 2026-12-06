using Microsoft.AspNetCore.Http;
using ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

namespace ScribeWorks.WebApi.Tests.Identity.Proxy.Kit;

// Registered for both mode readers by ProxyApiFixture. Names the identity from the request header X-Fake-Proxy-Email (and
// optionally X-Fake-Proxy-Name), or finds none, with plausible checks. It skips the settings, the peer and the pass-through
// list: ProxyIdentityReader decides those before it is called.
public sealed class FakeProxyReader : IProxyTokenReader, IProxyHeaderReader
{
    public const string EMAIL_HEADER = "X-Fake-Proxy-Email";

    public const string NAME_HEADER = "X-Fake-Proxy-Name";

    public Task<ProxyRead> ReadAsync(HttpRequest request, CancellationToken ct)
    {
        var email = request.Headers[EMAIL_HEADER].ToString().Trim().ToLowerInvariant();
        if (email.Length == 0)
        {
            return Task.FromResult(new ProxyRead(null, [new ProxyCheck("header", ProxyCheckOutcome.Failed, "No identity header on this request")]));
        }
        var name = request.Headers[NAME_HEADER].ToString().Trim();
        var checks = new List<ProxyCheck>
        {
            new("header", ProxyCheckOutcome.Passed, "Fake identity header"),
            new("email", ProxyCheckOutcome.Passed, email),
            new("name", ProxyCheckOutcome.Passed, name.Length == 0 ? "Not sent" : name),
        };
        return Task.FromResult(new ProxyRead(new ProxyIdentity(email, name.Length == 0 ? null : name), checks));
    }
}
