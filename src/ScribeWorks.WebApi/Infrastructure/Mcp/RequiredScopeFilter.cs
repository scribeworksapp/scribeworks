using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Agents.OAuth;

namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// The MCP call filter behind [RequiresScope]: a tool whose method carries the attribute is refused, without running, when
// the agent's token lacks that scope. Only "rename" exists (OAuthScopes); read is what every token holds.
public static class RequiredScopeFilter
{
    public static McpRequestHandler<CallToolRequestParams, CallToolResult> Filter(McpRequestHandler<CallToolRequestParams, CallToolResult> next)
        => (context, cancellationToken) =>
        {
            var required = context.MatchedPrimitive?.Metadata.OfType<RequiresScopeAttribute>().FirstOrDefault();
            return required?.Scope == OAuthScopes.RENAME && !context.Services!.GetRequiredService<ICurrentAgent>().CanRename
                ? ValueTask.FromResult(McpToolErrors.Refusal(McpToolErrors.NOT_ALLOWED_TO_RENAME))
                : next(context, cancellationToken);
        };
}
