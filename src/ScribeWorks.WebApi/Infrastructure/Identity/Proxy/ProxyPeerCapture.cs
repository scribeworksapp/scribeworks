using System.Net;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// Records the raw TCP peer on every request, before forwarded headers run, so plain-header mode can trust loopback and the
// configured proxies only.
public static class ProxyPeerCapture
{
    public static WebApplication UseProxyPeerCapture(this WebApplication app)
    {
        app.Use((context, next) =>
        {
            context.Features.Set<IProxyPeer>(new CapturedPeer(context.Connection.RemoteIpAddress));
            return next(context);
        });
        return app;
    }

    private sealed class CapturedPeer(IPAddress? remoteAddress) : IProxyPeer
    {
        public IPAddress? RemoteAddress { get; } = remoteAddress;
    }
}
