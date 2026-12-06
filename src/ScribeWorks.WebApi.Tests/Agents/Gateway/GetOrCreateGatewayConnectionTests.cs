using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Features.Agents.OAuth.Data;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

[TestFixture]
public class GetOrCreateGatewayConnectionTests : GatewayCollisionFixture
{
    [Test]
    public async Task GetOrCreateGateway_WhenLiveRowAlreadyExists_ShouldReturnIt()
    {
        const string email = "gw-inserted-live@example.test";
        await TestUsers.ApprovedAsync(email);
        var userId = await UserIdAsync(email);
        var expectedId = McpGatewayConnectionIds.ForUser(userId, 0);
        var now = Clock.GetUtcNow();
        await UseAsync<AppDbContext>(async db =>
        {
            await SeedGatewayClientAsync(db, now);
            db.AgentConnections.Add(new AgentConnection
            {
                Id = expectedId,
                UserId = userId,
                ClientId = McpGatewayClient.ClientId,
                ClientName = McpGatewayClient.ClientName,
                ClientSite = McpGatewayClient.ClientSite,
                Scope = McpGatewayClient.Scope,
                ConnectedAt = now,
                RefreshExpiresAt = now + Features.Agents.OAuth.Stores.OAuthLifetimes.RefreshToken,
            });
            await db.SaveChangesAsync();
        });

        var connection = await UseAsync<IAgentConnections, AgentConnectionView>(connections => connections.GetOrCreateGatewayAsync(userId));

        connection.Id.ShouldBe(expectedId);
        (await GatewayCountAsync(userId)).ShouldBe(1);
    }

    [Test]
    public async Task GetOrCreateGateway_WhenRevokedRowExists_ShouldCreateNewLiveConnection()
    {
        const string email = "gw-revoked-row@example.test";
        await TestUsers.ApprovedAsync(email);
        var userId = await UserIdAsync(email);
        var now = Clock.GetUtcNow();
        var revokedId = McpGatewayConnectionIds.ForUser(userId, 0);
        await UseAsync<AppDbContext>(async db =>
        {
            await SeedGatewayClientAsync(db, now);
            db.AgentConnections.Add(new AgentConnection
            {
                Id = revokedId,
                UserId = userId,
                ClientId = McpGatewayClient.ClientId,
                ClientName = McpGatewayClient.ClientName,
                ClientSite = McpGatewayClient.ClientSite,
                Scope = McpGatewayClient.Scope,
                ConnectedAt = now,
                RefreshExpiresAt = now + Features.Agents.OAuth.Stores.OAuthLifetimes.RefreshToken,
                RevokedAt = now,
            });
            await db.SaveChangesAsync();
        });

        var connection = await UseAsync<IAgentConnections, AgentConnectionView>(connections => connections.GetOrCreateGatewayAsync(userId));

        connection.Id.ShouldBe(McpGatewayConnectionIds.ForUser(userId, 1));
        connection.Id.ShouldNotBe(revokedId);
        (await LiveGatewayCountAsync(userId)).ShouldBe(1);
    }

    [Test, Repeat(5)]
    public async Task GetOrCreateGateway_WhenInsertRacesALiveRow_ShouldReturnTheLiveWinner()
    {
        const string email = "gw-collision-live@example.test";
        await TestUsers.ApprovedAsync(email);
        var userId = await UserIdAsync(email);
        Harness.Mode = GatewayInsertCollisionMode.CompeteWithLiveRow;

        var connection = await UseAsync<IAgentConnections, AgentConnectionView>(connections => connections.GetOrCreateGatewayAsync(userId));

        connection.Id.ShouldBe(McpGatewayConnectionIds.ForUser(userId, 0));
        (await LiveGatewayCountAsync(userId)).ShouldBe(1);
    }

    [Test, Repeat(5)]
    public async Task GetOrCreateGateway_WhenInsertRacesARevokedRow_ShouldCreateTheNextLiveConnection()
    {
        const string email = "gw-collision-revoked@example.test";
        await TestUsers.ApprovedAsync(email);
        var userId = await UserIdAsync(email);
        Harness.Mode = GatewayInsertCollisionMode.CompeteThenRevoke;

        var connection = await UseAsync<IAgentConnections, AgentConnectionView>(connections => connections.GetOrCreateGatewayAsync(userId));

        connection.Id.ShouldBe(McpGatewayConnectionIds.ForUser(userId, 1));
        (await LiveGatewayCountAsync(userId)).ShouldBe(1);
    }

    [Test, Repeat(5)]
    public async Task GetOrCreateGateway_WhenCollisionsNeverLeaveALiveRow_ShouldThrowGatewayConnectionUnavailable()
    {
        const string email = "gw-collision-exhaust@example.test";
        await TestUsers.ApprovedAsync(email);
        var userId = await UserIdAsync(email);
        Harness.Mode = GatewayInsertCollisionMode.AlwaysCompeteAndRevoke;

        await Should.ThrowAsync<GatewayConnectionUnavailableException>(() =>
            UseAsync<IAgentConnections, AgentConnectionView>(connections => connections.GetOrCreateGatewayAsync(userId)));

        (await LiveGatewayCountAsync(userId)).ShouldBe(0);
    }

    [Test]
    public async Task GetOrCreateGateway_WhenTwoCallsRace_ShouldLeaveAtMostOneLiveConnection()
    {
        const string email = "gw-method-race@example.test";
        await TestUsers.ApprovedAsync(email);
        var userId = await UserIdAsync(email);
        var tasks = Enumerable.Range(0, 2)
            .Select(_ => UseAsync<IAgentConnections, AgentConnectionView>(connections => connections.GetOrCreateGatewayAsync(userId)))
            .ToArray();
        var results = await Task.WhenAll(tasks);

        (await LiveGatewayCountAsync(userId)).ShouldBe(1);
        results.Select(c => c.Id).Distinct().Count().ShouldBe(1);
    }

    private Task<Guid> UserIdAsync(string email)
        => UseAsync<Features.Accounts.IUserAccounts, Guid>(async accounts =>
        {
            var user = await accounts.SignInAsync(email, email.Split('@')[0], null);
            return user.Id;
        });

    private Task<int> GatewayCountAsync(Guid userId)
        => UseAsync<AppDbContext, int>(db => db.AgentConnections.CountAsync(c => c.UserId == userId && c.ClientId == McpGatewayClient.ClientId));

    private Task<int> LiveGatewayCountAsync(Guid userId)
        => UseAsync<AppDbContext, int>(db => db.AgentConnections.CountAsync(c => c.UserId == userId && c.ClientId == McpGatewayClient.ClientId && c.RevokedAt == null));

    private static async Task SeedGatewayClientAsync(AppDbContext db, DateTimeOffset now)
    {
        if (await db.OAuthClients.AnyAsync(c => c.ClientId == McpGatewayClient.ClientId))
        {
            return;
        }
        db.OAuthClients.Add(new OAuthClientRow
        {
            ClientId = McpGatewayClient.ClientId,
            ClientName = McpGatewayClient.ClientName,
            ClientUri = null,
            RedirectUrisJson = "[]",
            CreatedAt = now,
        });
        await db.SaveChangesAsync();
    }
}