using System.Net;
using System.Net.Sockets;

namespace ScribeWorks.AppCompat.Journeys;

// Other agents share the host, so a server never takes a port by number. The operating system picks one that is free now.
public static class FreePort
{
    public static int Find()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }
}
