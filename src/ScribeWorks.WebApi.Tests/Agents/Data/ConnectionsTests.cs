using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Features.Agents.OAuth.Stores;

namespace ScribeWorks.WebApi.Tests.Agents.Data;

[TestFixture]
public class ConnectionsTests : AgentsDataFixture
{
    [Test]
    public async Task Connections_WhenTheSameClientConnectsAgain_ShouldReplaceTheOldOne()
    {
        const string EMAIL = "replace@example.test";
        var first = await ConnectAsync(EMAIL);
        var second = await ConnectAsync(EMAIL);
        var resource = await ResourceAsync();

        var listed = await AgentConnectionsHelper.ListConnectionsAsync(this, EMAIL);

        listed.Select(c => c.Id).ShouldBe([second.ConnectionId]);
        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(first.AccessToken, resource))).ShouldBeNull();
        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(second.AccessToken, resource))).ShouldNotBeNull();
    }

    [Test]
    public async Task Connections_WhenAnotherSiteOrPersonConnects_ShouldKeepTheOthers()
    {
        const string EMAIL = "keep@example.test";
        await ConnectAsync(EMAIL, site: "claude.ai");
        await ConnectAsync(EMAIL, site: "other.example.com");
        await ConnectAsync("keep-other@example.test", site: "claude.ai");

        var listed = await AgentConnectionsHelper.ListConnectionsAsync(this, EMAIL);

        listed.Select(c => c.ClientSite).ShouldBe(["other.example.com", "claude.ai"], ignoreOrder: true);
        (await AgentConnectionsHelper.ListConnectionsAsync(this, "keep-other@example.test")).Count.ShouldBe(1);
    }

    [Test]
    public async Task Connections_WhenAllRevokedForAPerson_ShouldEndEveryAgent()
    {
        const string EMAIL = "revoke-all@example.test";
        var a = await ConnectAsync(EMAIL);
        var b = await ConnectAsync(EMAIL, site: "other.example.com");
        var other = await ConnectAsync("revoke-all-other@example.test");
        var resource = await ResourceAsync();
        var userId = await UseAsync<Features.Accounts.IUserAccounts, Guid>(async accounts => (await accounts.SignInAsync(EMAIL, "x", null)).Id);

        await UseAsync<IAgentConnections>(c => c.RevokeAllForUserAsync(userId));

        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(a.AccessToken, resource))).ShouldBeNull();
        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(b.AccessToken, resource))).ShouldBeNull();
        (await UseAsync<IAgentTokens, AgentPrincipal?>(t => t.ValidateAsync(other.AccessToken, resource))).ShouldNotBeNull();
    }

    [Test]
    public async Task Connections_WhenTheClientHasNoUri_ShouldTakeTheSiteFromItsFirstRedirect()
    {
        var client = await UseAsync<IOAuthClients, OAuthClient>(c => c.RegisterAsync(new ClientRegistration("Bare", null, ["https://app.example.com/cb"])));

        client.Site.ShouldBe("app.example.com");
    }
}
