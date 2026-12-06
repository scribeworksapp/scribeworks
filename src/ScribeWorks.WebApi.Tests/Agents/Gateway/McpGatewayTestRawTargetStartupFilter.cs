using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http.Features;

namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

// TestServer often leaves IHttpRequestFeature.RawTarget empty; Kestrel sets it from the request line. Tests set it through a
// header so AgentBearerHandler's exact-/mcp check matches production.
internal sealed class McpGatewayTestRawTargetStartupFilter : IStartupFilter
{
    internal const string RawTargetHeader = "X-Mcp-Gateway-Test-Raw-Target";

    internal const string ForceEmptyRawTargetHeader = "X-Mcp-Gateway-Test-Force-Empty-Raw-Target";

    public Action<IApplicationBuilder> Configure(Action<IApplicationBuilder> next) =>
        app =>
        {
            app.Use(async (context, nextMiddleware) =>
            {
                var feature = context.Features.Get<IHttpRequestFeature>();
                if (feature is not null)
                {
                    if (context.Request.Headers.ContainsKey(ForceEmptyRawTargetHeader))
                    {
                        feature.RawTarget = string.Empty;
                    }
                    else if (context.Request.Headers.TryGetValue(RawTargetHeader, out var rawValues)
                             && rawValues.Count == 1
                             && rawValues[0] is { Length: > 0 } rawTarget)
                    {
                        feature.RawTarget = rawTarget;
                    }
                    else if (string.IsNullOrEmpty(feature.RawTarget))
                    {
                        var path = string.IsNullOrEmpty(feature.Path)
                            ? context.Request.Path.Value ?? string.Empty
                            : feature.Path;
                        feature.RawTarget = path + (feature.QueryString ?? string.Empty);
                    }
                }

                await nextMiddleware(context);
            });
            next(app);
        };
}