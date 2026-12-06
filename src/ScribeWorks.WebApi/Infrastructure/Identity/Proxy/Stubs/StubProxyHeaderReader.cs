using Agoda.IoC.Core;

#pragma warning disable S1135 // a stub that says what replaces it
namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy.Stubs;

// TODO: returns no identity; the header reader replaces this class.
[RegisterSingleton(For = typeof(IProxyHeaderReader))]
public sealed class StubProxyHeaderReader : IProxyHeaderReader
{
    public Task<ProxyRead> ReadAsync(HttpRequest request, CancellationToken ct) => Task.FromResult(new ProxyRead(null, []));
}
