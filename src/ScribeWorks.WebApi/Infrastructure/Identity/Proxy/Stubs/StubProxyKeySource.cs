using Agoda.IoC.Core;

#pragma warning disable S1135 // a stub that says what replaces it
namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy.Stubs;

// TODO: returns no keys; the real key source replaces this class.
[RegisterSingleton(For = typeof(IProxyKeySource))]
public sealed class StubProxyKeySource : IProxyKeySource
{
    public Task<ProxyKeySet?> GetAsync(string? keyId, CancellationToken ct) => Task.FromResult<ProxyKeySet?>(null);
}
