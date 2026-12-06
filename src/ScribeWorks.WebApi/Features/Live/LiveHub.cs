using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Live.Access;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Device;

namespace ScribeWorks.WebApi.Features.Live;

// /hubs/live (contract L0): server to client only. A connection joins its person's group, and the admins group when the
// person is an approved admin, and then receives ILiveEvents' events as "liveEvent" messages. It has no client-callable
// methods. The caller is read from Context.User only: under Server-Sent Events and long polling the request that opened the
// connection is gone, so ICurrentUser and IHttpContextAccessor are empty or stale. LiveHubPolicy admits a pending person
// (their own group carries accountChanged, which moves the Pending page on) and refuses a rejected one at negotiate.
//
// Every connection is registered with HubConnections for the session sweep, and one opened with a device session with
// DeviceConnections, so ending that session aborts it (contract L3). A device connection whose session ended as it opened
// is aborted before it joins any group. If OnConnectedAsync throws after registering, it unregisters before rethrowing,
// because SignalR then never calls OnDisconnectedAsync.
[Authorize(Policy = LiveHubPolicy.NAME)]
public sealed class LiveHub(HubConnections connections, DeviceConnections deviceConnections, HubClosingConnections closing) : Hub
{
    public const string PATH = "/hubs/live";

    public const string EVENT_METHOD = "liveEvent";

    public const string ADMINS_GROUP = "admins";

    public static string PersonGroup(Guid userId) => "user:" + userId.ToString("D");

    public override async Task OnConnectedAsync()
    {
        var user = Context.User ?? throw new HubException("The connection has no signed-in caller.");
        var sessionId = DeviceSessionClaim.Of(user);
        connections.Opened(Context);
        try
        {
            if (sessionId is { } id && !await deviceConnections.AddAsync(id, Context))
            {
                return;
            }
            var userId = Guid.Parse(user.FindFirstValue(ScribeWorksClaims.USER_ID)!);
            await Groups.AddToGroupAsync(Context.ConnectionId, PersonGroup(userId), Context.ConnectionAborted);
            if (user.FindFirstValue(ScribeWorksClaims.IS_ADMIN) == SessionPrincipal.IS_ADMIN_VALUE
                && user.FindFirstValue(ScribeWorksClaims.STATE) == nameof(UserState.Approved))
            {
                await Groups.AddToGroupAsync(Context.ConnectionId, ADMINS_GROUP, Context.ConnectionAborted);
            }
            await base.OnConnectedAsync();
        }
        catch
        {
            // SignalR does not call OnDisconnectedAsync when OnConnectedAsync throws, so undo the registration here, or the
            // sweep would re-check this dead connection every round for good.
            Unregister(sessionId);
            throw;
        }
    }

    public override async Task OnDisconnectedAsync(Exception? exception)
    {
        Unregister(Context.User is { } user ? DeviceSessionClaim.Of(user) : null);
        await base.OnDisconnectedAsync(exception);
    }

    private void Unregister(Guid? sessionId)
    {
        connections.Closed(Context.ConnectionId);
        closing.Closed(Context.ConnectionId);
        if (sessionId is { } id)
        {
            deviceConnections.Remove(id, Context.ConnectionId);
        }
    }
}
