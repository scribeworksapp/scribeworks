using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Features.Agents.OAuth.Stores;

namespace ScribeWorks.WebApi.Tests.Agents.Data;

[TestFixture]
public class TokensTests : AgentsDataFixture
{
    [Test]
    public async Task Tokens_WhenValidated_ShouldReturnThePersonAndScope()
    {
        var (connectionId, access, _) = await ConnectAsync("tokens-ok@example.test", scope: OAuthScopesRead);
        var resource = await ResourceAsync();

        var principal = await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(access, resource));

        principal.ShouldNotBeNull();
        principal.ConnectionId.ShouldBe(connectionId);
        principal.ClientName.ShouldBe(CLAUDE);
        principal.Scope.ShouldBe(OAuthScopesRead);
        (await AgentConnectionsHelper.ListConnectionsAsync(this, "tokens-ok@example.test")).Single().Id.ShouldBe(principal.ConnectionId);
    }

    [Test]
    public async Task Tokens_WhenRevokedExpiredOrOtherResource_ShouldReturnNull()
    {
        var resource = await ResourceAsync();
        var revoked = await ConnectAsync("tokens-revoked@example.test");
        var other = await ConnectAsync("tokens-other@example.test");
        await UseAsync<IAgentTokens>(t => t.RevokeAsync(revoked.AccessToken));

        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(revoked.AccessToken, resource))).ShouldBeNull();
        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(other.AccessToken, "http://localhost/other"))).ShouldBeNull();
        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync("not-a-token", resource))).ShouldBeNull();
        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(other.AccessToken, resource))).ShouldNotBeNull();

        Clock.Advance(OAuthLifetimes.AccessToken + TimeSpan.FromSeconds(1));

        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(other.AccessToken, resource))).ShouldBeNull();
    }

    [Test]
    public async Task Tokens_WhenTheConnectionIsRevoked_ShouldReturnNull()
    {
        const string EMAIL = "tokens-conn@example.test";
        var (connectionId, access, _) = await ConnectAsync(EMAIL);
        var resource = await ResourceAsync();
        var owner = await OwnerAsync(EMAIL);

        (await UseAsync<IAgentConnections, bool>(c => c.RevokeAsync(owner, connectionId))).ShouldBeTrue();

        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(access, resource))).ShouldBeNull();
        (await AgentConnectionsHelper.ListConnectionsAsync(this, EMAIL)).ShouldBeEmpty();
        (await UseAsync<IAgentConnections, bool>(c => c.RevokeAsync(owner, connectionId))).ShouldBeFalse();
    }

    [Test]
    public async Task Tokens_WhenThePersonIsRejected_ShouldReturnNull()
    {
        const string EMAIL = "tokens-rejected@example.test";
        var (_, access, refresh) = await ConnectAsync(EMAIL);
        var resource = await ResourceAsync();
        var client = (await AgentConnectionsHelper.ListConnectionsAsync(this, EMAIL)).Single().ClientId;

        await TestUsers.RejectedAsync(EMAIL);

        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(access, resource))).ShouldBeNull();
        (await UseAsync<IAgentTokens, AgentTokenPair?>(t => t.RefreshAsync(refresh, client))).ShouldBeNull();
    }

    [Test]
    public async Task Refresh_WhenUsedOnce_ShouldRotateAndKeepTheScope()
    {
        const string EMAIL = "refresh-ok@example.test";
        var (_, access, refresh) = await ConnectAsync(EMAIL, scope: OAuthScopesRead);
        var client = (await AgentConnectionsHelper.ListConnectionsAsync(this, EMAIL)).Single().ClientId;

        var next = await UseAsync<IAgentTokens, AgentTokenPair?>(t => t.RefreshAsync(refresh, client));

        next.ShouldNotBeNull();
        next.Scope.ShouldBe(OAuthScopesRead);
        next.RefreshToken.ShouldNotBe(refresh);
        var resource = await ResourceAsync();
        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(next.AccessToken, resource))).ShouldNotBeNull();
        (await UseAsync<IAgentTokens, AgentTokenPair?>(t => t.RefreshAsync(refresh, "another-client"))).ShouldBeNull();
        access.ShouldNotBe(next.AccessToken);
    }

    [Test]
    public async Task Refresh_WhenReplayed_ShouldRevokeTheConnection()
    {
        const string EMAIL = "refresh-replay@example.test";
        var (_, _, refresh) = await ConnectAsync(EMAIL);
        var client = (await AgentConnectionsHelper.ListConnectionsAsync(this, EMAIL)).Single().ClientId;
        var rotated = await UseAsync<IAgentTokens, AgentTokenPair?>(t => t.RefreshAsync(refresh, client));
        rotated.ShouldNotBeNull();
        var resource = await ResourceAsync();

        var replay = await UseAsync<IAgentTokens, AgentTokenPair?>(t => t.RefreshAsync(refresh, client));

        replay.ShouldBeNull();
        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(rotated.AccessToken, resource))).ShouldBeNull();
        (await UseAsync<IAgentTokens, AgentTokenPair?>(t => t.RefreshAsync(rotated.RefreshToken, client))).ShouldBeNull();
        (await AgentConnectionsHelper.ListConnectionsAsync(this, EMAIL)).ShouldBeEmpty();
    }

    [Test]
    public async Task Touch_WhenCalledTwiceInAMinute_ShouldStampOnce()
    {
        const string EMAIL = "touch@example.test";
        var (connectionId, _, _) = await ConnectAsync(EMAIL);

        await UseAsync<IAgentTokens>(t => t.TouchAsync(connectionId));
        var first = (await AgentConnectionsHelper.ListConnectionsAsync(this, EMAIL)).Single().LastUsedAt;
        Clock.Advance(TimeSpan.FromSeconds(30));
        await UseAsync<IAgentTokens>(t => t.TouchAsync(connectionId));
        var second = (await AgentConnectionsHelper.ListConnectionsAsync(this, EMAIL)).Single().LastUsedAt;
        Clock.Advance(TimeSpan.FromSeconds(31));
        await UseAsync<IAgentTokens>(t => t.TouchAsync(connectionId));
        var third = (await AgentConnectionsHelper.ListConnectionsAsync(this, EMAIL)).Single().LastUsedAt;

        first.ShouldNotBeNull();
        second.ShouldBe(first);
        third!.Value.ShouldBeGreaterThan(first.Value);
    }

    [Test]
    public async Task Connections_WhenTheRefreshTokenRunsOut_ShouldListAsExpired()
    {
        const string EMAIL = "expired@example.test";
        await ConnectAsync(EMAIL);

        Clock.Advance(OAuthLifetimes.RefreshToken + TimeSpan.FromMinutes(1));

        (await AgentConnectionsHelper.ListConnectionsAsync(this, EMAIL)).Single().State.ShouldBe(AgentConnectionState.Expired);
    }

    private const string OAuthScopesRead = "read";

    private async Task<Guid> OwnerAsync(string email)
        => await UseAsync<IUserAccounts, Guid>(async accounts => (await accounts.SignInAsync(email, "x", null)).Id);
}
