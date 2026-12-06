using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Agents.Activity;

namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// The MCP call filter that writes one activity row per tool call (D7, C4): the tool, what it acted on (IToolActivity) and how
// it ended. It is registered outermost, so a call the scope filter refused is a row too. A call that matches no tool
// writes nothing. The result is told from the tool result's error sentence, which is one of McpToolErrors' two fixed ones
// for not found and not allowed, and anything else is Failed.
public static class ToolActivityFilter
{
    public static McpRequestHandler<CallToolRequestParams, CallToolResult> Filter(McpRequestHandler<CallToolRequestParams, CallToolResult> next)
        => async (context, cancellationToken) =>
        {
            var tool = context.MatchedPrimitive?.Metadata.OfType<McpServerToolAttribute>().FirstOrDefault()?.Name ?? context.Params?.Name;
            if (context.MatchedPrimitive == null || tool == null)
            {
                return await next(context, cancellationToken);
            }
            var outcome = AgentActivityResult.Failed;
            try
            {
                var result = await next(context, cancellationToken);
                outcome = ResultOf(result);
                return result;
            }
            finally
            {
                await RecordAsync(context.Services!, tool, outcome);
            }
        };

    private static AgentActivityResult ResultOf(CallToolResult result)
        => result.IsError != true
            ? AgentActivityResult.Ok
            : (result.Content.FirstOrDefault() as TextContentBlock)?.Text switch
            {
                McpToolErrors.NO_RECORDING => AgentActivityResult.NotFound,
                McpToolErrors.NOT_ALLOWED_TO_RENAME => AgentActivityResult.NotAllowed,
                _ => AgentActivityResult.Failed,
            };

    private static Task RecordAsync(IServiceProvider services, string tool, AgentActivityResult result)
    {
        var agent = services.GetRequiredService<ICurrentAgent>();
        var target = services.GetRequiredService<IToolActivity>();
        return services.GetRequiredService<IAgentActivityLog>().RecordAsync(
            new AgentActivityEntry(agent.UserId, agent.ConnectionId, agent.ClientName, tool, target.RecordingId, target.Label, result));
    }
}
