namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// Header mode: reads the proxy's plain email header, from a trusted peer only.
public interface IProxyHeaderReader
{
    Task<ProxyRead> ReadAsync(HttpRequest request, CancellationToken ct);
}
