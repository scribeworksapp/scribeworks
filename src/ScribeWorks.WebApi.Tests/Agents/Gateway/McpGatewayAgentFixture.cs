using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Infrastructure.Mcp;
using ScribeWorks.WebApi.Tests.Agents.Data;

namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

public abstract class McpGatewayAgentFixture : AgentsDataFixture
{
    protected const string EmailHeaderName = "x-gateway-email";
    protected const string AgentHeaderName = "x-mcp-forwarded-for";
    protected const string MappedAgent = "meeting-router";
    protected const string MappedEmail = "gateway-mapped@example.test";
    protected const string ResourceMetadata = "Bearer resource_metadata=\"http://localhost/.well-known/oauth-protected-resource/mcp\"";
    protected virtual bool AgentHeaderSettingEnabled => true;
    protected override Dictionary<string, string?> ExtraConfig
    {
        get
        {
            var config = new Dictionary<string, string?>
            {
                [McpGatewaySettings.EmailHeaderKey] = EmailHeaderName,
                [McpGatewaySettings.AgentsKey] = $"{MappedAgent}={MappedEmail}",
            };
            if (AgentHeaderSettingEnabled)
            {
                config[McpGatewaySettings.AgentHeaderKey] = AgentHeaderName;
            }
            return config;
        }
    }
    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
        services.AddSingleton<IStartupFilter, McpGatewayTestRawTargetStartupFilter>();
}
