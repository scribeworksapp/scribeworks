using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Agents.Activity;

namespace ScribeWorks.WebApi.Tests.Agents.Mcp;

// An app whose /mcp also serves McpProbeTools. Its own fixture, so the probes never show in a tool list check.
public abstract class McpProbeFixture : ApiTestFixture
{
    protected override Action<IServiceCollection>? ConfigureTestServices => services => services.AddMcpServer().WithTools<McpProbeTools>();

    // The person's activity rows, newest first, through the same service Settings › Agents reads.
    protected Task<IReadOnlyList<AgentActivity>> ActivityOfAsync(string email)
        => AgentConnectionsHelper.InScopeAsync(this, async services =>
        {
            var user = await services.GetRequiredService<Features.Accounts.IUserAccounts>().SignInAsync(email, email.Split('@')[0], null);
            return (await services.GetRequiredService<IAgentActivityLog>().PageAsync(user.Id, null, null, 50)).Rows;
        });
}
