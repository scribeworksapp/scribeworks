using System.Net;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Infrastructure.Identity.Proxy;

// Whether a TCP peer may speak for the proxy: loopback, or inside SCRIBEWORKS_TRUSTED_PROXIES (an IPv4-mapped form counts as
// the IPv4 address).
[RegisterSingleton]
public sealed class TrustedPeer(IConfiguration configuration)
{
    private readonly IReadOnlyList<IPNetwork> _networks = TrustedProxiesSetup.Parse(configuration[TrustedProxiesSetup.CONFIG_KEY]);

    public bool IsTrusted(IPAddress? peer)
    {
        if (peer is null)
        {
            return false;
        }
        IPAddress[] forms = peer.IsIPv4MappedToIPv6 ? [peer, peer.MapToIPv4()] : [peer];
        return forms.Any(address => IPAddress.IsLoopback(address) || _networks.Any(network => network.Contains(address)));
    }
}
