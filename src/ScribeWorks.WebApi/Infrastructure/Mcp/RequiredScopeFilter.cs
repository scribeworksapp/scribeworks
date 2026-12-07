using System.Text.Json;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Agents.OAuth;
using ScribeWorks.WebApi.Features.Agents.Tools;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// The MCP call filter behind [RequiresScope]: a tool whose method carries the attribute is refused, without running, when
// the agent's token lacks that scope. Only "rename" exists (OAuthScopes); read is what every token holds.
public static class RequiredScopeFilter
{
    public static McpRequestHandler<CallToolRequestParams, CallToolResult> Filter(McpRequestHandler<CallToolRequestParams, CallToolResult> next)
        => async (context, cancellationToken) =>
        {
            var required = context.MatchedPrimitive?.Metadata.OfType<RequiresScopeAttribute>().FirstOrDefault();
            if (required?.Scope != OAuthScopes.RENAME || context.Services!.GetRequiredService<ICurrentAgent>().CanRename)
            {
                return await next(context, cancellationToken);
            }

            await NameTargetAsync(context);
            return McpToolErrors.Refusal(McpToolErrors.NOT_ALLOWED_TO_RENAME);
        };

    // The refused call never reaches its tool, so the tool cannot say which recording it was for. Read the recording argument
    // and resolve it as the tools do: only the caller's own recording becomes the target, anything else leaves it empty.
    private static async Task NameTargetAsync(RequestContext<CallToolRequestParams> context)
    {
        if (context.Params?.Arguments?.TryGetValue("recording", out var argument) != true || argument.ValueKind != JsonValueKind.String)
        {
            return;
        }

        try
        {
            var own = await context.Services!.GetRequiredService<IAgentRecordings>().OwnAsync(argument.GetString()!);
            context.Services!.GetRequiredService<IToolActivity>().Target(own.Id, own.Title);
        }
        catch (NotFoundException)
        {
            // Not found or not theirs: no target, and the refusal is the same sentence.
        }
    }
}
