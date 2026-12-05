using System.Security.Claims;
using Agoda.IoC.Core;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.DeviceSessions;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Identity.Device;

namespace ScribeWorks.WebApi.Features.Live.Access;

// IHubSessionCheck against the stores. They are read in a scope of their own, as DeviceBearerHandler reads them, because this
// is a singleton that runs outside any request (in the sweep) or under a request that is not the caller's (a long-polling
// connection's).
[RegisterSingleton(For = typeof(IHubSessionCheck))]
public sealed class HubSessionCheck(IServiceScopeFactory scopes) : IHubSessionCheck
{
    public async Task<bool> AllowsAsync(ClaimsPrincipal caller)
    {
        if (!Guid.TryParse(caller.FindFirstValue(ScribeWorksClaims.USER_ID), out var userId))
        {
            return false;
        }
        await using var scope = scopes.CreateAsyncScope();
        var user = await scope.ServiceProvider.GetRequiredService<IUserAccounts>().FindAsync(userId);
        if (user == null || user.State == UserState.Rejected)
        {
            return false;
        }
        if (DeviceSessionClaim.Of(caller) is not { } sessionId)
        {
            return true;
        }
        var sessions = scope.ServiceProvider.GetRequiredService<IDeviceSessions>();
        return await sessions.FindAsync(sessionId) is { } session && sessions.IsLive(session);
    }
}
