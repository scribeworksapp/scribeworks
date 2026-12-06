using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Diagnostics;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Features.Agents.OAuth.Data;
using ScribeWorks.WebApi.Features.Agents.OAuth.Stores;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Tests.Agents.Gateway;

// Before a gateway connection insert is sent, inserts a competing row with the same id through another context so the real
// save hits a unique violation and GetOrCreateGatewayAsync runs its collision path.
public sealed class GatewayInsertCollisionInterceptor(IServiceScopeFactory scopes, GatewayInsertCollisionHarness harness, TimeProvider clock)
    : SaveChangesInterceptor
{
    private static readonly AsyncLocal<int> CompetingDepth = new();

    public override async ValueTask<InterceptionResult<int>> SavingChangesAsync(
        DbContextEventData eventData,
        InterceptionResult<int> result,
        CancellationToken cancellationToken = default)
    {
        if (harness.Mode == GatewayInsertCollisionMode.Off
            || CompetingDepth.Value > 0
            || eventData.Context is not AppDbContext db)
        {
            return await base.SavingChangesAsync(eventData, result, cancellationToken);
        }

        foreach (var client in PendingGatewayClientInserts(db))
        {
            if (harness.Mode == GatewayInsertCollisionMode.FailGatewayOAuthClientSave)
            {
                throw new DbUpdateException("Gateway OAuth client save failed.", new InvalidOperationException("simulated database failure"));
            }
            if (harness.Mode == GatewayInsertCollisionMode.SpuriousUniqueViolationOnOAuthClientSave)
            {
                throw GatewayTestDbExceptions.UniqueViolation("spurious oauth client unique");
            }
            if (harness.Mode == GatewayInsertCollisionMode.CompeteOAuthClientInsert)
            {
                await CompeteOAuthClientAsync(cancellationToken);
            }
        }

        foreach (var connection in PendingGatewayConnectionInserts(db))
        {
            if (harness.Mode == GatewayInsertCollisionMode.FailGatewayConnectionSave)
            {
                throw new DbUpdateException("Gateway connection save failed.", new InvalidOperationException("simulated database failure"));
            }
            if (harness.Mode == GatewayInsertCollisionMode.SpuriousUniqueViolationOnConnectionSave)
            {
                throw GatewayTestDbExceptions.UniqueViolation("spurious connection unique");
            }

            if (harness.Mode == GatewayInsertCollisionMode.CompeteWithOtherUsersRowAtSameId
                && harness.CompetingUserId is { } competingUserId)
            {
                await CompeteAsync(connection, revoke: true, userId: competingUserId, cancellationToken);
            }

            if (harness.Mode is GatewayInsertCollisionMode.CompeteWithLiveRow
                or GatewayInsertCollisionMode.CompeteThenRevoke
                or GatewayInsertCollisionMode.AlwaysCompeteAndRevoke
                or GatewayInsertCollisionMode.CompeteRevokeUntilLastSaveThenLive
                or GatewayInsertCollisionMode.FinalAttemptRevokedWithLiveSuccessor)
            {
                if (harness.Mode is not GatewayInsertCollisionMode.AlwaysCompeteAndRevoke
                    && harness.Mode is not GatewayInsertCollisionMode.CompeteRevokeUntilLastSaveThenLive
                    && harness.Mode is not GatewayInsertCollisionMode.FinalAttemptRevokedWithLiveSuccessor
                    && await db.AgentConnections.AsNoTracking()
                        .AnyAsync(c => c.UserId == connection.UserId && c.ClientId == McpGatewayClient.ClientId, cancellationToken))
                {
                    continue;
                }
                if (harness.Mode is GatewayInsertCollisionMode.CompeteRevokeUntilLastSaveThenLive
                    or GatewayInsertCollisionMode.FinalAttemptRevokedWithLiveSuccessor)
                {
                    harness.GatewayConnectionSaveAttempts++;
                    if (harness.GatewayConnectionSaveAttempts < 5)
                    {
                        await CompeteAsync(connection, revoke: true, cancellationToken);
                    }
                    else if (harness.Mode == GatewayInsertCollisionMode.CompeteRevokeUntilLastSaveThenLive)
                    {
                        await CompeteAsync(connection, revoke: false, cancellationToken);
                    }
                    else
                    {
                        await CompeteAsync(connection, revoke: true, cancellationToken);
                        await InsertLiveSuccessorAsync(connection, cancellationToken);
                    }
                }
                else
                {
                    var revoke = harness.Mode is GatewayInsertCollisionMode.CompeteThenRevoke
                        or GatewayInsertCollisionMode.AlwaysCompeteAndRevoke;
                    await CompeteAsync(connection, revoke, cancellationToken);
                }
            }
        }

        return await base.SavingChangesAsync(eventData, result, cancellationToken);
    }

    private static IEnumerable<OAuthClientRow> PendingGatewayClientInserts(AppDbContext db)
        => db.ChangeTracker.Entries<OAuthClientRow>()
            .Where(e => e.State == EntityState.Added && e.Entity.ClientId == McpGatewayClient.ClientId)
            .Select(e => e.Entity);

    private static IEnumerable<AgentConnection> PendingGatewayConnectionInserts(AppDbContext db)
        => db.ChangeTracker.Entries<AgentConnection>()
            .Where(e => e.State == EntityState.Added && e.Entity.ClientId == McpGatewayClient.ClientId)
            .Select(e => e.Entity);

    private async Task InsertLiveSuccessorAsync(AgentConnection template, CancellationToken cancellationToken)
    {
        CompetingDepth.Value++;
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var other = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var now = clock.GetUtcNow();
            await EnsureGatewayClientAsync(other, now, cancellationToken);
            var revokedCount = await other.AgentConnections.AsNoTracking()
                .CountAsync(c => c.UserId == template.UserId && c.ClientId == McpGatewayClient.ClientId && c.RevokedAt != null, cancellationToken);
            var successorId = McpGatewayConnectionIds.ForUser(template.UserId, revokedCount);
            var connectedAt = harness.CompetitorConnectedAt ?? now;
            other.AgentConnections.Add(new AgentConnection
            {
                Id = successorId,
                UserId = template.UserId,
                ClientId = template.ClientId,
                ClientName = template.ClientName,
                ClientSite = template.ClientSite,
                Scope = template.Scope,
                ConnectedAt = connectedAt,
                RefreshExpiresAt = template.RefreshExpiresAt,
            });
            await other.SaveChangesAsync(cancellationToken);
        }
        finally
        {
            CompetingDepth.Value--;
        }
    }

    private Task CompeteAsync(AgentConnection template, bool revoke, CancellationToken cancellationToken)
        => CompeteAsync(template, revoke, template.UserId, cancellationToken);

    private async Task CompeteAsync(AgentConnection template, bool revoke, Guid userId, CancellationToken cancellationToken)
    {
        CompetingDepth.Value++;
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var other = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var now = clock.GetUtcNow();
            await EnsureGatewayClientAsync(other, now, cancellationToken);
            var connectedAt = harness.CompetitorConnectedAt ?? template.ConnectedAt;
            other.AgentConnections.Add(new AgentConnection
            {
                Id = template.Id,
                UserId = userId,
                ClientId = template.ClientId,
                ClientName = template.ClientName,
                ClientSite = template.ClientSite,
                Scope = template.Scope,
                ConnectedAt = connectedAt,
                RefreshExpiresAt = template.RefreshExpiresAt,
            });
            await other.SaveChangesAsync(cancellationToken);
            if (revoke)
            {
                var row = await other.AgentConnections.SingleAsync(c => c.Id == template.Id, cancellationToken);
                row.RevokedAt = now;
                await other.SaveChangesAsync(cancellationToken);
            }
        }
        finally
        {
            CompetingDepth.Value--;
        }
    }

    private async Task CompeteOAuthClientAsync(CancellationToken cancellationToken)
    {
        CompetingDepth.Value++;
        try
        {
            await using var scope = scopes.CreateAsyncScope();
            var other = scope.ServiceProvider.GetRequiredService<AppDbContext>();
            var now = clock.GetUtcNow();
            if (await other.OAuthClients.AnyAsync(c => c.ClientId == McpGatewayClient.ClientId, cancellationToken))
            {
                return;
            }
            other.OAuthClients.Add(new OAuthClientRow
            {
                ClientId = McpGatewayClient.ClientId,
                ClientName = McpGatewayClient.ClientName,
                ClientUri = null,
                RedirectUrisJson = "[]",
                CreatedAt = now,
            });
            await other.SaveChangesAsync(cancellationToken);
        }
        finally
        {
            CompetingDepth.Value--;
        }
    }

    private static async Task EnsureGatewayClientAsync(AppDbContext db, DateTimeOffset now, CancellationToken cancellationToken)
    {
        if (await db.OAuthClients.AnyAsync(c => c.ClientId == McpGatewayClient.ClientId, cancellationToken))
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
        await db.SaveChangesAsync(cancellationToken);
    }
}