using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Features.Agents.OAuth.Stores;
using ScribeWorks.WebApi.Infrastructure;

namespace ScribeWorks.WebApi.Tests.Agents;

// Connects agents and looks at what the flow did, without the browser: everything goes through the real services resolved
// from the fixture's host (C5). Read-only for every other task; if something is missing, report it.
public static class AgentConnectionsHelper
{
    private const string REDIRECT_PATH = "/oauth/callback";

    // Approves the person, registers a client named clientName whose site is clientSite, connects it with scope and
    // issues its tokens, as Allow and the token endpoint do.
    public static Task<(Guid ConnectionId, string AccessToken, string RefreshToken)> ConnectAsync(
        ApiTestFixture fixture, string email, string clientName, string clientSite, string scope)
        => InScopeAsync(fixture, async services =>
        {
            await fixture.TestUsers.ApprovedAsync(email);
            var userId = await UserIdAsync(services, email);
            var client = await services.GetRequiredService<IOAuthClients>()
                .RegisterAsync(new ClientRegistration(clientName, $"https://{clientSite}", [$"https://{clientSite}{REDIRECT_PATH}"]));
            var connection = await services.GetRequiredService<IAgentConnections>().CreateAsync(userId, client.ClientId, scope);
            var tokens = await services.GetRequiredService<IAgentTokens>().IssueAsync(connection.Id);
            return (connection.Id, tokens.AccessToken, tokens.RefreshToken);
        });

    // The person's connections that are not revoked, newest first, with scope and state.
    public static Task<IReadOnlyList<AgentConnectionView>> ListConnectionsAsync(ApiTestFixture fixture, string email)
        => InScopeAsync(fixture, async services => await services.GetRequiredService<IAgentConnections>().ListAsync(await UserIdAsync(services, email)));

    // What Allow granted: redeems the code as the token endpoint does. Null when the code doesn't redeem.
    public static Task<CodeGrant?> RedeemAsync(ApiTestFixture fixture, string code, string verifier, string redirectUri, string clientId)
        => InScopeAsync(fixture, async services =>
            await services.GetRequiredService<IOAuthCodes>()
                .RedeemAsync(code, clientId, redirectUri, verifier, services.GetRequiredService<IPublicUrls>().Mcp));

    // The MCP resource this host hands out, which is what ValidateAsync takes.
    public static Task<string> McpResourceAsync(ApiTestFixture fixture) => InScopeAsync(fixture, services => Task.FromResult(services.GetRequiredService<IPublicUrls>().Mcp));

    // Runs action in a fresh scope of the fixture's host. A scope has no request, so one for http://localhost stands in
    // unless the fixture sets SCRIBEWORKS_PUBLIC_URL.
    public static async Task<T> InScopeAsync<T>(ApiTestFixture fixture, Func<IServiceProvider, Task<T>> action)
    {
        using var scope = fixture.Factory.Services.CreateScope();
        var context = new DefaultHttpContext();
        context.Request.Scheme = "http";
        context.Request.Host = new HostString("localhost");
        scope.ServiceProvider.GetRequiredService<IHttpContextAccessor>().HttpContext = context;
        return await action(scope.ServiceProvider);
    }

    private static async Task<Guid> UserIdAsync(IServiceProvider services, string email)
        => (await services.GetRequiredService<Features.Accounts.IUserAccounts>().SignInAsync(email, email.Split('@')[0], null)).Id;
}
