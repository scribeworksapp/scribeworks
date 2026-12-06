using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Tests.Agents.Mcp;

// Tools that exist only on McpProbeFixture's host, added through ConfigureTestServices, to drive the call filters, the errors and
// the agent's identity through the real transport without the five real tools' fake bodies.
[McpServerToolType]
public sealed class McpProbeTools
{
    [McpServerTool(Name = "probe_whoami")]
    public Task<CallToolResult> WhoAmI(ICurrentUser user, ICurrentAgent agent)
        => McpToolErrors.Run(() => Task.FromResult(new
        {
            UserId = user.Id,
            AgentUserId = agent.UserId,
            agent.ConnectionId,
            agent.ClientName,
            agent.CanRename,
        }));

    // Acts on a target, as a real tool does, and answers as the kind says.
    [McpServerTool(Name = "probe_act")]
    public Task<CallToolResult> Act(IToolActivity activity, string kind)
    {
        activity.Target(null, "Weekly team sync");
        return McpToolErrors.Run<object>(() => kind switch
        {
            "not_found" => throw new NotFoundException(McpToolErrors.NO_RECORDING),
            "bad_request" => throw new BadRequestException("title: required"),
            _ => Task.FromResult<object>(new { Answer = 42 }),
        });
    }
}
