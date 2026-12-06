using Agoda.IoC.Core;

#pragma warning disable S1135 // a stub that says what replaces it
namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy.Stubs;

// TODO: returns no identity; the token reader replaces this class.
[RegisterSingleton(For = typeof(IProxyTokenReader))]
public sealed class StubProxyTokenReader : IProxyTokenReader
{
    public Task<ProxyRead> ReadAsync(HttpRequest request, CancellationToken ct) => Task.FromResult(new ProxyRead(null, []));
}
