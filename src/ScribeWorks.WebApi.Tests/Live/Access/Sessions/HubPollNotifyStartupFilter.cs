using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;

namespace ScribeWorks.WebApi.Tests.Live.Access.Sessions;

// Lets EndsSessionBeforeCheck wait for a hub long poll before it ends the armed session.
internal sealed class HubPollNotifyStartupFilter(EndsSessionBeforeCheck ends) : IStartupFilter
{
    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next)
    {
        return app =>
        {
            app.Use(async (context, nextMiddleware) =>
            {
                if (context.Request.Path.StartsWithSegments("/hubs/live", StringComparison.OrdinalIgnoreCase)
                    && HttpMethods.IsGet(context.Request.Method)
                    && context.Request.Query.ContainsKey("id"))
                {
                    ends.HubPollObserved();
                }
                await nextMiddleware();
            });
            next(app);
        };
    }
}