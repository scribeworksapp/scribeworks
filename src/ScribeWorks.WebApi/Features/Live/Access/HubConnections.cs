using Agoda.IoC.Core;
using Microsoft.AspNetCore.SignalR;

namespace ScribeWorks.WebApi.Features.Live.Access;

// The LiveHub connections open on this instance, so HubSessionSweep can re-check each one. LiveHub adds a connection when it
// opens and removes it when it closes. Snapshot lists them in the order they opened, so a sweep checks the oldest first.
[RegisterSingleton(Concrete = true)]
public sealed class HubConnections
{
    private readonly Lock _lock = new();

    private readonly Dictionary<string, (long Order, HubCallerContext Connection)> _open = [];

    private long _opened;

    public void Opened(HubCallerContext connection)
    {
        lock (_lock)
        {
            _open[connection.ConnectionId] = (_opened++, connection);
        }
    }

    public void Closed(string connectionId)
    {
        lock (_lock)
        {
            _open.Remove(connectionId);
        }
    }

    public bool TryGet(string connectionId, out HubCallerContext connection)
    {
        lock (_lock)
        {
            if (_open.TryGetValue(connectionId, out var entry))
            {
                connection = entry.Connection;
                return true;
            }
        }
        connection = null!;
        return false;
    }

    public IReadOnlyList<HubCallerContext> Snapshot()
    {
        lock (_lock)
        {
            return [.. _open.Values.OrderBy(o => o.Order).Select(o => o.Connection)];
        }
    }
}
