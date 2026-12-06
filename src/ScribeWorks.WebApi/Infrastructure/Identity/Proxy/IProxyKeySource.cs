namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// The proxy's signing keys. The real source fetches them on first use, never at startup.
public interface IProxyKeySource
{
    Task<ProxyKeySet?> GetAsync(string? keyId, CancellationToken ct);
}
