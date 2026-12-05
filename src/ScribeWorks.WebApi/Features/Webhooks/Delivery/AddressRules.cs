using System.Net;
using System.Net.Sockets;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Which addresses a webhook may point at (decisions D9 and D25, contract H7). A personal webhook needs https and only public
// addresses; a server webhook, set up by an admin, may use any. The same IsPublic decides the connection itself, so a name
// can't change between this check and the send.
public interface IAddressRules
{
    // Null when the URL is allowed, else the sentence the web shows.
    Task<string?> ProblemAsync(string url, WebhookScope scope);

    bool IsPublic(IPAddress address);
}

[RegisterSingleton(For = typeof(IAddressRules))]
public sealed class AddressRules(IHostAddresses hosts) : IAddressRules
{
    public const string NOT_A_URL = "That isn't a URL.";

    public const string NOT_HTTPS = "The URL must start with https.";

    public const string PRIVATE_NETWORK = "That address is on a private network. Ask an admin to add it as a server webhook.";

    public async Task<string?> ProblemAsync(string url, WebhookScope scope)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || (uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeHttps))
        {
            return NOT_A_URL;
        }
        if (scope == WebhookScope.Server)
        {
            return null;
        }
        if (uri.Scheme != Uri.UriSchemeHttps)
        {
            return NOT_HTTPS;
        }
        var addresses = IPAddress.TryParse(uri.Host.Trim('[', ']'), out var literal) ? [literal] : await hosts.ResolveAsync(uri.Host);
        return addresses.All(IsPublic) ? null : PRIVATE_NETWORK;
    }

    public bool IsPublic(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6)
        {
            return IsPublic(address.MapToIPv4());
        }
        return address.AddressFamily switch
        {
            AddressFamily.InterNetwork => IsPublicV4(address.GetAddressBytes()),
            AddressFamily.InterNetworkV6 => IsPublicV6(address.GetAddressBytes()),
            _ => false,
        };
    }

    private static bool IsPublicV4(byte[] a) => !(
        a[0] == 0                                          // this network, unspecified
        || a[0] == 10                                      // private
        || (a[0] == 100 && a[1] is >= 64 and <= 127)       // carrier-grade NAT
        || a[0] == 127                                     // loopback
        || (a[0] == 169 && a[1] == 254)                    // link-local
        || (a[0] == 172 && a[1] is >= 16 and <= 31)        // private
        || (a[0] == 192 && a[1] == 0 && a[2] is 0 or 2)    // protocol assignments, documentation
        || (a[0] == 192 && a[1] == 88 && a[2] == 99)       // old 6to4 relay
        || (a[0] == 192 && a[1] == 168)                    // private
        || (a[0] == 198 && a[1] is 18 or 19)               // benchmarking
        || (a[0] == 198 && a[1] == 51 && a[2] == 100)      // documentation
        || (a[0] == 203 && a[1] == 0 && a[2] == 113)       // documentation
        || a[0] >= 224);                                   // multicast, reserved, broadcast

    // Only global unicast (2000::/3) can be public, minus the ranges set aside inside it. 6to4 is judged by the IPv4 address
    // it carries.
    private static bool IsPublicV6(byte[] a)
    {
        if ((a[0] & 0xE0) != 0x20)
        {
            return false;
        }
        if (a[0] == 0x20 && a[1] == 0x02)
        {
            return IsPublicV4([a[2], a[3], a[4], a[5]]);
        }
        var isTeredo = a[0] == 0x20 && a[1] == 0x01 && a[2] == 0 && a[3] == 0;
        var isDocumentation = a[0] == 0x20 && a[1] == 0x01 && a[2] == 0x0D && a[3] == 0xB8;
        return !isTeredo && !isDocumentation;
    }
}
