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

        var inserts = db.ChangeTracker.Entries<AgentConnection>()
            .Where(e => e.State == EntityState.Added && e.Entity.ClientId == McpGatewayClient.ClientId)
            .Select(e => e.Entity)
            .ToList();
        foreach (var connection in inserts)
        {
            if (harness.Mode is not GatewayInsertCollisionMode.AlwaysCompeteAndRevoke
                && await db.AgentConnections.AsNoTracking()
                    .AnyAsync(c => c.UserId == connection.UserId && c.ClientId == McpGatewayClient.ClientId, cancellationToken))
            {
                continue;
            }
            await CompeteAsync(connection, cancellationToken);
        }

        return await base.SavingChangesAsync(eventData, result, cancellationToken);
    }

    private async Task CompeteAsync(AgentConnection template, CancellationToken cancellationToken)
    {
        CompetingDepth.Value++;
        try
        {
        await using var scope = scopes.CreateAsyncScope();
        var other = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var now = clock.GetUtcNow();
        await EnsureGatewayClientAsync(other, now, cancellationToken);
        other.AgentConnections.Add(new AgentConnection
        {
            Id = template.Id,
            UserId = template.UserId,
            ClientId = template.ClientId,
            ClientName = template.ClientName,
            ClientSite = template.ClientSite,
            Scope = template.Scope,
            ConnectedAt = template.ConnectedAt,
            RefreshExpiresAt = template.RefreshExpiresAt,
        });
        await other.SaveChangesAsync(cancellationToken);
        if (harness.Mode is GatewayInsertCollisionMode.CompeteThenRevoke or GatewayInsertCollisionMode.AlwaysCompeteAndRevoke)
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