namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// Token mode: verifies the proxy's signed token and reads who it names.
public interface IProxyTokenReader
{
    Task<ProxyRead> ReadAsync(HttpRequest request, CancellationToken ct);
}
