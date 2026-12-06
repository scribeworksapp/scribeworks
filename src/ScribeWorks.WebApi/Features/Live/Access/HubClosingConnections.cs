using System.Security.Claims;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Infrastructure.Identity.Device;

namespace ScribeWorks.WebApi.Features.Live.Access;

// Hub connections the server is aborting because the device session ended (contract L3). Long-polling authenticates every
// poll; one can arrive after the session row ended but while the transport is still closing. While the id is here,
// DeviceBearerHandler re-authenticates that poll as the connection's caller so SignalR answers 204, not 401 session_ended.
[RegisterSingleton(Concrete = true)]
public sealed class HubClosingConnections
{
    private readonly Lock _lock = new();

    private readonly Dictionary<string, ClaimsPrincipal> _closing = [];

    public void MarkClosing(string connectionId, ClaimsPrincipal caller)
    {
        lock (_lock)
        {
            _closing[connectionId] = caller;
        }
    }

    public bool TryAuthenticate(string connectionId, Guid sessionId, out ClaimsPrincipal caller)
    {
        lock (_lock)
        {
            if (_closing.TryGetValue(connectionId, out var principal)
                && DeviceSessionClaim.Of(principal) == sessionId)
            {
                caller = principal;
                return true;
            }
        }
        caller = null!;
        return false;
    }

    public void Closed(string connectionId)
    {
        lock (_lock)
        {
            _closing.Remove(connectionId);
        }
    }
}