using Microsoft.AspNetCore.Hosting;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Infrastructure.Mcp;
using ScribeWorks.WebApi.Tests.Agents.Data;

namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

// MCP gateway header enabled for contract C4 tests.
public abstract class McpGatewayFixture : AgentsDataFixture
{
    protected const string Header = "x-gateway-email";

    protected const string ResourceMetadata = "Bearer resource_metadata=\"http://localhost/.well-known/oauth-protected-resource/mcp\"";

    protected override Dictionary<string, string?> ExtraConfig => new()
    {
        [McpGatewaySettings.EmailHeaderKey] = Header,
    };

    protected override Action<IServiceCollection>? ConfigureTestServices => services =>
        services.AddSingleton<IStartupFilter, McpGatewayTestRawTargetStartupFilter>();
}