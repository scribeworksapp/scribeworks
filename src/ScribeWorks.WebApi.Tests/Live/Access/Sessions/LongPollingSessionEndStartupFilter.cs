using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Runs ahead of the app pipeline (before authentication and SignalR). While the test holds polls, the transport has no pending poll.
public sealed class LongPollingSessionEndStartupFilter(LongPollingSessionEndSynchronizer sync) : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next)
    {
        return app =>
        {
            app.Use(async (context, nextMiddleware) =>
            {
                if (!IsHubLongPollGet(context.Request))
                {
                    await nextMiddleware(context);
                    return;
                }
                sync.EnsureHoldTakingActiveForZeroPassthroughRequirement();
                if (!sync.TryTakeHoldSlot())
                {
                    await nextMiddleware(context);
                    sync.MaybeCompletePassthroughHubLongPollGet();
                    sync.MaybeCompleteFlushAfterPassthroughPoll();
                    return;
                }
                try
                {
                    await sync.HoldUntilReleaseAsync(context.RequestAborted);
                    sync.BeginCapturingHeldPollResponse();
                    await nextMiddleware(context);
                }
                finally
                {
                    sync.ReleaseHeldPollIfAny();
                }
            });
            next(app);
        };
    }

    private static bool IsHubLongPollGet(HttpRequest request)
        => request.Path.StartsWithSegments("/hubs/live", StringComparison.OrdinalIgnoreCase)
            && HttpMethods.IsGet(request.Method)
            && request.Query.ContainsKey("id");
}
