using Microsoft.AspNetCore.Authentication;
using ModelContextProtocol.Protocol;
using ModelContextProtocol.Server;
using ScribeWorks.WebApi.Features.Findings;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ShipLean.Findings.Mcp;

namespace ScribeWorks.WebApi.Infrastructure.Mcp;

// The MCP server agents connect to: Program.cs calls these two hooks, and everything about the transport lives here.
public static class McpSetup
{
    private const string INSTRUCTIONS = "ScribeWorks holds the person's own voice recordings and their transcripts. List or search recordings, read a transcript a "
        + "page at a time, and rename a recording. Every result carries a url that opens the recording at that moment.";

    // Streamable HTTP, stateless (each request carries its own bearer and is checked on its own), with every tool in this
    // assembly discovered from its [McpServerToolType] class. The Agent policy accepts only the AgentBearer scheme.
    public static IServiceCollection AddScribeWorksMcp(this IServiceCollection services)
    {
        services.AddAuthentication()
            .AddScheme<AuthenticationSchemeOptions, AgentBearerHandler>(AgentPolicy.SCHEME, _ => { });
        services.AddAuthorizationBuilder()
            .AddPolicy(AgentPolicy.NAME, policy => policy.AddAuthenticationSchemes(AgentPolicy.SCHEME).RequireAuthenticatedUser());
        // The filters run in the order they are added. Findings comes before the activity filter, and that before the scope
        // filter, so a call the scope filter refused is counted and recorded too.
        services.AddMcpServer(options =>
            {
                options.ToolCollection ??= [];
                options.ServerInfo = new Implementation { Name = "ScribeWorks", Version = "1.0.0" };
                options.ServerInstructions = INSTRUCTIONS;
            })
            .WithRequestFilters(filters => filters.AddCallToolFilter(FindingsReadyFilter.Filter))
            .WithFindings(FindingsSettings.APP, ScribeWorksClaims.USER_ID)
            .WithHttpTransport(options => options.Stateless = true)
            .WithToolsFromAssembly(ApiMarker.Assembly)
            .WithRequestFilters(filters => filters.AddCallToolFilter(ToolActivityFilter.Filter).AddCallToolFilter(RequiredScopeFilter.Filter));
        // After the SDK has put every tool in the collection: close each inputSchema. Stateless mode builds these options on
        // every request, so McpToolSchemaTightening tightens each tool only the first time, under a lock.
        services.AddOptions<McpServerOptions>()
            .PostConfigure<McpToolSchemaTightening>((options, tightening) => tightening.Apply(options.ToolCollection ?? []));
        return services;
    }

    public static WebApplication MapScribeWorksMcp(this WebApplication app)
    {
        app.MapMcp(AgentPolicy.MCP_PATH).RequireAuthorization(AgentPolicy.NAME).AddEndpointFilterFactory((_, next) => context => new AgentsOffFilter().InvokeAsync(context, next));
        return app;
    }
}
