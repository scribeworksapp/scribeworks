using Microsoft.Extensions.DependencyInjection;

namespace ScribeWorks.WebApi.Tests.Agents.Data;

// The base for the stores' tests: the real services from a scope, with the fixture's clock.
public abstract class AgentsDataFixture : ApiTestFixture
{
    protected const string CLAUDE = "Claude";

    protected const string CLAUDE_SITE = "claude.ai";

    protected const string READ_RENAME = "read rename";

    protected Task<TResult> UseAsync<TService, TResult>(Func<TService, Task<TResult>> action) where TService : notnull
        => AgentConnectionsHelper.InScopeAsync(this, services => action(services.GetRequiredService<TService>()));

    protected Task UseAsync<TService>(Func<TService, Task> action) where TService : notnull
        => UseAsync<TService, bool>(async service =>
        {
            await action(service);
            return true;
        });

    protected Task<string> ResourceAsync() => AgentConnectionsHelper.McpResourceAsync(this);

    protected Task<(Guid ConnectionId, string AccessToken, string RefreshToken)> ConnectAsync(string email, string site = CLAUDE_SITE, string scope = READ_RENAME)
        => AgentConnectionsHelper.ConnectAsync(this, email, CLAUDE, site, scope);
}
