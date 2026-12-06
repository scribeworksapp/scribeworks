using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Skips SignalR's pre-handshake GET, then signals the post-handshake poll so the session end runs while it is in flight.
public sealed class LongPollingSessionEndStartupFilter(LongPollingSessionEndSynchronizer sync) : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next)
    {
        return app =>
        {
            app.Use(async (context, nextMiddleware) =>
            {
                if (sync.IsArmed
                    && context.Request.Path.StartsWithSegments("/hubs/live", StringComparison.OrdinalIgnoreCase)
                    && HttpMethods.IsGet(context.Request.Method)
                    && context.Request.Query.ContainsKey("id"))
                {
                    if (sync.ShouldSkipAsInitialPoll())
                    {
                        await nextMiddleware(context);
                        return;
                    }
                    sync.PostHandshakePollSeen();
                }
                await nextMiddleware(context);
            });
            next(app);
        };
    }
}