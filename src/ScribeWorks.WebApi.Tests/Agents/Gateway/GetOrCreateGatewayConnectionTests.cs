using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Features.Agents.OAuth.Data;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Infrastructure.Mcp;
using ScribeWorks.WebApi.Tests.Agents;

namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

[TestFixture]
public class GetOrCreateGatewayConnectionTests : GatewayCollisionFixture
{
    [Test]
    public async Task GetOrCreateGateway_WhenLiveRowAlreadyExists_ShouldReturnIt()
    {
        var email = $"gw-inserted-live-{Guid.NewGuid():N}@example.test";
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
        var email = $"gw-revoked-row-{Guid.NewGuid():N}@example.test";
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

    [Test]
    public async Task GetOrCreateGateway_WhenInsertRacesALiveRow_ShouldReturnTheCompetingConnectedAt()
    {
        var email = $"gw-collision-live-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        var userId = await UserIdAsync(email);
        var competitorTime = Clock.GetUtcNow().AddHours(1);
        Harness.Mode = GatewayInsertCollisionMode.CompeteWithLiveRow;
        Harness.CompetitorConnectedAt = competitorTime;

        var connection = await UseAsync<IAgentConnections, AgentConnectionView>(connections => connections.GetOrCreateGatewayAsync(userId));

        connection.Id.ShouldBe(McpGatewayConnectionIds.ForUser(userId, 0));
        connection.ConnectedAt.ShouldBe(competitorTime);
        (await LiveGatewayCountAsync(userId)).ShouldBe(1);
    }

    [Test]
    public async Task GetOrCreateGateway_WhenInsertRacesARevokedRow_ShouldCreateTheNextLiveConnection()
    {
        var email = $"gw-collision-revoked-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        var userId = await UserIdAsync(email);
        Harness.Mode = GatewayInsertCollisionMode.CompeteThenRevoke;

        var connection = await UseAsync<IAgentConnections, AgentConnectionView>(connections => connections.GetOrCreateGatewayAsync(userId));

        connection.Id.ShouldBe(McpGatewayConnectionIds.ForUser(userId, 1));
        (await LiveGatewayCountAsync(userId)).ShouldBe(1);
    }

    [Test]
    public async Task GetOrCreateGateway_WhenLiveWinnerAppearsOnTheLastAttempt_ShouldReturnIt()
    {
        var email = $"gw-collision-last-live-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        var userId = await UserIdAsync(email);
        var competitorTime = Clock.GetUtcNow().AddDays(1);
        Harness.Mode = GatewayInsertCollisionMode.CompeteRevokeUntilLastSaveThenLive;
        Harness.CompetitorConnectedAt = competitorTime;

        var connection = await UseAsync<IAgentConnections, AgentConnectionView>(connections => connections.GetOrCreateGatewayAsync(userId));

        connection.ConnectedAt.ShouldBe(competitorTime);
        (await LiveGatewayCountAsync(userId)).ShouldBe(1);
    }

    [Test]
    public async Task GetOrCreateGateway_WhenFinalAttemptCollidesRevokedButLiveSuccessorExists_ShouldReturnTheSuccessor()
    {
        var email = $"gw-successor-final-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        var userId = await UserIdAsync(email);
        var successorTime = Clock.GetUtcNow().AddHours(2);
        Harness.Mode = GatewayInsertCollisionMode.FinalAttemptRevokedWithLiveSuccessor;
        Harness.CompetitorConnectedAt = successorTime;

        var connection = await UseAsync<IAgentConnections, AgentConnectionView>(connections => connections.GetOrCreateGatewayAsync(userId));

        var successorId = McpGatewayConnectionIds.ForUser(userId, 5);
        connection.Id.ShouldBe(successorId);
        connection.ConnectedAt.ShouldBe(successorTime);
        (await LiveGatewayCountAsync(userId)).ShouldBe(1);
    }

    [Test]
    public async Task GetOrCreateGateway_WhenCollidedIdBelongsToAnotherUser_ShouldThrowGatewayConnectionUnavailable()
    {
        var email = $"gw-wrong-owner-{Guid.NewGuid():N}@example.test";
        var otherEmail = $"gw-wrong-owner-other-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        await TestUsers.ApprovedAsync(otherEmail);
        var userId = await UserIdAsync(email);
        var otherUserId = await UserIdAsync(otherEmail);
        Harness.Mode = GatewayInsertCollisionMode.CompeteWithOtherUsersRowAtSameId;
        Harness.CompetingUserId = otherUserId;
        var attemptedId = McpGatewayConnectionIds.ForUser(userId, 0);

        await Should.ThrowAsync<GatewayConnectionUnavailableException>(() =>
            UseAsync<IAgentConnections, AgentConnectionView>(connections => connections.GetOrCreateGatewayAsync(userId)));

        (await LiveGatewayCountAsync(userId)).ShouldBe(0);
        (await UseAsync<AppDbContext, Guid>(db => db.AgentConnections.AsNoTracking().Where(c => c.Id == attemptedId).Select(c => c.UserId).SingleAsync()))
            .ShouldBe(otherUserId);
    }

    [Test]
    public async Task GetOrCreateGateway_WhenCollisionsNeverLeaveALiveRow_ShouldThrowGatewayConnectionUnavailable()
    {
        var email = $"gw-collision-exhaust-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        var userId = await UserIdAsync(email);
        Harness.Mode = GatewayInsertCollisionMode.AlwaysCompeteAndRevoke;

        await Should.ThrowAsync<GatewayConnectionUnavailableException>(() =>
            UseAsync<IAgentConnections, AgentConnectionView>(connections => connections.GetOrCreateGatewayAsync(userId)));

        (await LiveGatewayCountAsync(userId)).ShouldBe(0);
    }

    [Test]
    public async Task GetOrCreateGateway_WhenGatewayConnectionSaveFails_ShouldThrowGatewayConnectionUnavailable()
    {
        var email = $"gw-save-fail-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        var userId = await UserIdAsync(email);
        Harness.Mode = GatewayInsertCollisionMode.FailGatewayConnectionSave;

        await Should.ThrowAsync<GatewayConnectionUnavailableException>(() =>
            UseAsync<IAgentConnections, AgentConnectionView>(connections => connections.GetOrCreateGatewayAsync(userId)));
    }

    [Test]
    public async Task GetOrCreateGateway_WhenOAuthClientInsertCollides_ShouldUseTheWinningClient()
    {
        var email = $"gw-client-collision-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        var userId = await UserIdAsync(email);
        await UseAsync<AppDbContext>(async db =>
        {
            await db.AgentConnections.Where(c => c.ClientId == McpGatewayClient.ClientId).ExecuteDeleteAsync();
            await db.OAuthClients.Where(c => c.ClientId == McpGatewayClient.ClientId).ExecuteDeleteAsync();
        });
        Harness.Mode = GatewayInsertCollisionMode.CompeteOAuthClientInsert;

        var connection = await UseAsync<IAgentConnections, AgentConnectionView>(connections => connections.GetOrCreateGatewayAsync(userId));

        connection.ClientId.ShouldBe(McpGatewayClient.ClientId);
        (await UseAsync<AppDbContext, bool>(async db =>
            await db.OAuthClients.AnyAsync(c => c.ClientId == McpGatewayClient.ClientId))).ShouldBeTrue();
    }

    [Test]
    public async Task GetOrCreateGateway_WhenSpuriousUniqueViolationOnConnectionInsert_ShouldFailImmediately()
    {
        var email = $"gw-spurious-connection-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        var userId = await UserIdAsync(email);
        Harness.Mode = GatewayInsertCollisionMode.SpuriousUniqueViolationOnConnectionSave;

        await Should.ThrowAsync<GatewayConnectionUnavailableException>(() =>
            UseAsync<IAgentConnections, AgentConnectionView>(connections => connections.GetOrCreateGatewayAsync(userId)));

        (await LiveGatewayCountAsync(userId)).ShouldBe(0);
    }

    [Test]
    public async Task GetOrCreateGateway_WhenSpuriousUniqueViolationOnClientInsert_ShouldFailImmediately()
    {
        var email = $"gw-spurious-client-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        var userId = await UserIdAsync(email);
        await UseAsync<AppDbContext>(async db =>
        {
            await db.AgentConnections.Where(c => c.ClientId == McpGatewayClient.ClientId).ExecuteDeleteAsync();
            await db.OAuthClients.Where(c => c.ClientId == McpGatewayClient.ClientId).ExecuteDeleteAsync();
        });
        Harness.Mode = GatewayInsertCollisionMode.SpuriousUniqueViolationOnOAuthClientSave;

        await Should.ThrowAsync<GatewayConnectionUnavailableException>(() =>
            UseAsync<IAgentConnections, AgentConnectionView>(connections => connections.GetOrCreateGatewayAsync(userId)));
    }

    [Test]
    public async Task GetOrCreateGateway_WhenContextHasPendingChanges_ShouldThrowInvalidOperation()
    {
        var email = $"gw-pending-change-{Guid.NewGuid():N}@example.test";
        await TestUsers.ApprovedAsync(email);
        var userId = await UserIdAsync(email);

        await Should.ThrowAsync<InvalidOperationException>(() => AgentConnectionsHelper.InScopeAsync(this, async services =>
        {
            var db = services.GetRequiredService<AppDbContext>();
            var user = await db.Users.SingleAsync(u => u.Id == userId);
            user.Name = "pending";
            await services.GetRequiredService<IAgentConnections>().GetOrCreateGatewayAsync(userId);
            return true;
        }));
    }

    [Test]
    public async Task GetOrCreateGateway_WhenTwoCallsRace_ShouldLeaveAtMostOneLiveConnection()
    {
        var email = $"gw-method-race-{Guid.NewGuid():N}@example.test";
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