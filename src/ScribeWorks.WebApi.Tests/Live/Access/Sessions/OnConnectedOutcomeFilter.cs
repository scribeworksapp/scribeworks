using Microsoft.AspNetCore.SignalR;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Records whether LiveHub.OnConnectedAsync returned without throwing, so a poll 401 cannot hide a hub crash.
public sealed class OnConnectedOutcomeFilter : IHubFilter
{
    public Exception? Exception { get; private set; }

    public void Reset() => Exception = null;

    public async ValueTask OnConnectedAsync(HubLifetimeContext context, Func<HubLifetimeContext, Task> next)
    {
        try
        {
            await next(context);
        }
        catch (Exception ex)
        {
            Exception = ex;
            throw;
        }
    }
}