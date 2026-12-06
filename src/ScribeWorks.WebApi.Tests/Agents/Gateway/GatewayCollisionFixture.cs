using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Infrastructure.Mcp;
namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

public abstract class GatewayCollisionFixture : McpGatewayFixture
{
    protected const string GatewayUnavailableJson =
        """{"error":"gateway_connection_unavailable","message":"The MCP gateway connection could not be established. Try again shortly."}""";

    protected GatewayInsertCollisionHarness Harness { get; } = new();

    protected GatewayAgentConnectionLogs AgentConnectionLogs { get; } = new();

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
    {
        services.AddSingleton(Harness);
        services.AddSingleton<GatewayInsertCollisionInterceptor>();
        services.ConfigureDbContext<AppDbContext>((provider, options) =>
            options.AddInterceptors(provider.GetRequiredService<GatewayInsertCollisionInterceptor>()));
        services.AddSingleton<IStartupFilter, McpGatewayTestRawTargetStartupFilter>();
        services.AddSingleton<ILogger<AgentConnections>>(AgentConnectionLogs);
    };

    [SetUp]
    public void ResetCollisionHarness()
    {
        Harness.Reset();
        AgentConnectionLogs.Clear();
    }
}