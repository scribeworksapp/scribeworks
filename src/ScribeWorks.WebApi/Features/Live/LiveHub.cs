using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.SignalR;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Infrastructure.Identity;

namespace ScribeWorks.WebApi.Features.Live;

// /hubs/live (contract L0): server to client only. A connection joins its person's group, and the admins group when the
// person is an approved admin, and then receives ILiveEvents' events as "liveEvent" messages. It has no client-callable
// methods. The caller is read from Context.User only: under Server-Sent Events and long polling the request that opened the
// connection is gone, so ICurrentUser and IHttpContextAccessor are empty or stale. LiveHubPolicy admits a pending person
// (their own group carries accountChanged, which moves the Pending page on) and refuses a rejected one at negotiate.
[Authorize(Policy = LiveHubPolicy.NAME)]
public sealed class LiveHub : Hub
{
    public const string PATH = "/hubs/live";

    public const string EVENT_METHOD = "liveEvent";

    public const string ADMINS_GROUP = "admins";

    public static string PersonGroup(Guid userId) => "user:" + userId.ToString("D");

    public override async Task OnConnectedAsync()
    {
        var user = Context.User ?? new ClaimsPrincipal();
        var userId = Guid.Parse(user.FindFirstValue(ScribeWorksClaims.USER_ID)!);
        await Groups.AddToGroupAsync(Context.ConnectionId, PersonGroup(userId), Context.ConnectionAborted);
        if (user.FindFirstValue(ScribeWorksClaims.IS_ADMIN) == SessionPrincipal.IS_ADMIN_VALUE
            && user.FindFirstValue(ScribeWorksClaims.STATE) == nameof(UserState.Approved))
        {
            await Groups.AddToGroupAsync(Context.ConnectionId, ADMINS_GROUP, Context.ConnectionAborted);
        }
        await base.OnConnectedAsync();
    }
}
