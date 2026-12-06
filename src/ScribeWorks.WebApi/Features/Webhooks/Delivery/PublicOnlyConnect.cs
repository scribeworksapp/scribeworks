using System.Net;
using System.Net.Sockets;
using Agoda.IoC.Core;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// The connection callback of the "webhooks" client (contract H7): resolves the host itself and connects only to an address
// IAddressRules accepts, so a name that changed after it was checked can't reach a private network.
[RegisterSingleton]
public sealed class PublicOnlyConnect(IHostAddresses hosts, IAddressRules rules)
{
    public async ValueTask<Stream> ConnectAsync(SocketsHttpConnectionContext context, CancellationToken ct)
        => await ConnectAsync(context.DnsEndPoint, ct);

    public async ValueTask<Stream> ConnectAsync(DnsEndPoint endpoint, CancellationToken ct)
    {
        var addresses = await hosts.ResolveAsync(endpoint.Host);
        if (addresses.Length == 0 || !addresses.All(rules.IsPublic))
        {
            throw new HttpRequestException("That address is on a private network.");
        }
        SocketException? last = null;
        foreach (var address in addresses)
        {
            var socket = new Socket(address.AddressFamily, SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
            try
            {
                await socket.ConnectAsync(new IPEndPoint(address, endpoint.Port), ct);
                return new NetworkStream(socket, ownsSocket: true);
            }
            catch (SocketException e)
            {
                socket.Dispose();
                last = e;
            }
            catch
            {
                // Cancelled or timed out: close the socket before the error leaves.
                socket.Dispose();
                throw;
            }
        }
        throw new HttpRequestException("Couldn't connect.", last);
    }
}
