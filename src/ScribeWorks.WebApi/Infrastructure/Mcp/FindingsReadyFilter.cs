using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Findings;

namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// Runs just outside the Findings package's own filter, for the two things that filter takes from its surroundings: the admin's
// switch, read on each call so every instance follows it, and the request's host, which names the installation. With
// SCRIBEWORKS_PUBLIC_URL set the host is the public one, so a gateway's or proxy's internal host name is never sent and an
// agent counts under the same installation as the web app. Nothing in a tool reads the request's host while that is set.
public static class FindingsReadyFilter
{
    public static McpRequestHandler<CallToolRequestParams, CallToolResult> Filter(McpRequestHandler<CallToolRequestParams, CallToolResult> next)
        => async (context, cancellationToken) =>
        {
            var services = context.Services!;
            await services.GetRequiredService<IFindingsSwitch>().IsOnAsync();
            if (services.GetRequiredService<IHttpContextAccessor>().HttpContext?.Request is { } request)
            {
                var asked = $"{request.Scheme}://{request.Host}";
                var issuer = PublicOrigins.Issuer(services.GetRequiredService<IConfiguration>(), asked);
                // Authority leaves out the scheme's default port, which HostString.FromUriComponent would add. Without a public
                // URL the host stays as it came, because the tools build their links from it.
                if (issuer != asked && Uri.TryCreate(issuer, UriKind.Absolute, out var origin))
                    request.Host = new HostString(origin.Authority);
            }
            return await next(context, cancellationToken);
        };
}
