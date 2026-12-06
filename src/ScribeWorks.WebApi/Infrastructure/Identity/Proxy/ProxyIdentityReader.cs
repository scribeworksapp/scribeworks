using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

public interface IProxyIdentityReader
{
    Task<ProxyRead> ReadAsync(HttpRequest request, CancellationToken ct);
}

// Dispatches to the mode's reader. Nothing is read when proxy sign-in is off or the path is a pass-through one, where
// ScribeWorks never looks at proxy identity.
[RegisterSingleton(For = typeof(IProxyIdentityReader))]
public sealed class ProxyIdentityReader(ProxySignInSettings settings, IProxyTokenReader tokenReader, IProxyHeaderReader headerReader)
    : IProxyIdentityReader
{
    private static readonly ProxyRead NONE = new(null, []);

    public Task<ProxyRead> ReadAsync(HttpRequest request, CancellationToken ct)
    {
        if (settings.Mode == ProxySignInMode.Off || ProxyPassThroughPaths.IsPassThrough(request.HttpContext))
        {
            return Task.FromResult(NONE);
        }
        return settings.Mode == ProxySignInMode.Token ? tokenReader.ReadAsync(request, ct) : headerReader.ReadAsync(request, ct);
    }
}
