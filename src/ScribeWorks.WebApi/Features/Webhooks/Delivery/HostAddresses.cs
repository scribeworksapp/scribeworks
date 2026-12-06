using System.Net;
using System.Net.Sockets;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Real DNS. A name that can't be found gives no addresses: the send then fails with its own error.
[RegisterSingleton(For = typeof(IHostAddresses))]
public sealed class HostAddresses : IHostAddresses
{
    public async Task<IPAddress[]> ResolveAsync(string host)
    {
        try
        {
            return await Dns.GetHostAddressesAsync(host);
        }
        catch (SocketException)
        {
            return [];
        }
    }
}
