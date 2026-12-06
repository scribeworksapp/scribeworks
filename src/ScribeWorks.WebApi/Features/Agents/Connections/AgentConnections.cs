using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.OAuth.Data;
using ScribeWorks.WebApi.Features.Agents.OAuth.Stores;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.Connections;

// The agents a person has allowed. Revoking a connection also revokes its tokens, which is what ends the agent.
public interface IAgentConnections
{
    // Adds a connection for the client, and first revokes the same person's active connection with the same client name
    // and site (D19), so one agent is never listed twice. Its refresh token starts now. NotFoundException for an unknown client.
    Task<AgentConnectionView> CreateAsync(Guid userId, string clientId, string scope);

    // The person's connections that are not revoked, newest first.
    Task<IReadOnlyList<AgentConnectionView>> ListAsync(Guid userId);

    // False for an unknown id, another person's or one already revoked.
    Task<bool> RevokeAsync(Guid userId, Guid id);

    // Revokes every connection of the person (a rejection, S14). Nobody to revoke is not an error.
    Task RevokeAllForUserAsync(Guid userId);

    // Revokes one connection whoever owns it, for a refresh token that was replayed.
    Task RevokeConnectionAsync(Guid connectionId);

    // The person's live MCP gateway connection, or a new one when every gateway connection is revoked. Safe under concurrent
    // first calls.
    Task<AgentConnectionView> GetOrCreateGatewayAsync(Guid userId);
}

[RegisterPerRequest(For = typeof(IAgentConnections))]
public sealed class AgentConnections(AppDbContext db, IOAuthClients clients, TimeProvider clock, ILogger<AgentConnections> logger) : IAgentConnections
{
    public async Task<AgentConnectionView> CreateAsync(Guid userId, string clientId, string scope)
    {
        var client = await clients.FindAsync(clientId) ?? throw new NotFoundException("client_not_found");
        var now = clock.GetUtcNow();
        var site = client.Site;
        var connection = new AgentConnection
        {
            Id = Guid.NewGuid(),
            UserId = userId,
            ClientId = clientId,
            ClientName = client.ClientName,
            ClientSite = site,
            Scope = scope,
            ConnectedAt = now,
            RefreshExpiresAt = now + OAuthLifetimes.RefreshToken,
        };
        // The older connection is revoked and the new one added in one transaction, so a failure leaves one or the other.
        await using var transaction = await db.Database.BeginTransactionAsync();
        await RevokeWhereAsync(c => c.UserId == userId && c.ClientName == client.ClientName && c.ClientSite == site && c.RevokedAt == null && c.ClientId != McpGatewayClient.ClientId, now);
        db.AgentConnections.Add(connection);
        await db.SaveChangesAsync();
        await transaction.CommitAsync();
        return ToView(connection, now);
    }

    public async Task<IReadOnlyList<AgentConnectionView>> ListAsync(Guid userId)
    {
        var now = clock.GetUtcNow();
        var rows = await db.AgentConnections.AsNoTracking().Where(c => c.UserId == userId && c.RevokedAt == null).OrderByDescending(c => c.ConnectedAt).ToListAsync();
        return [.. rows.Select(c => ToView(c, now))];
    }

    public async Task<bool> RevokeAsync(Guid userId, Guid id)
        => await RevokeWhereAsync(c => c.UserId == userId && c.Id == id && c.RevokedAt == null, clock.GetUtcNow()) > 0;

    public async Task RevokeAllForUserAsync(Guid userId)
        => await RevokeWhereAsync(c => c.UserId == userId && c.RevokedAt == null, clock.GetUtcNow());

    public async Task RevokeConnectionAsync(Guid connectionId)
        => await RevokeWhereAsync(c => c.Id == connectionId && c.RevokedAt == null, clock.GetUtcNow());

    private const int GatewayCreateAttempts = 5;

    public async Task<AgentConnectionView> GetOrCreateGatewayAsync(Guid userId)
    {
        EnsureNoPendingChanges();
        await EnsureGatewayClientAsync();
        for (var attempt = 0; attempt < GatewayCreateAttempts; attempt++)
        {
            var now = clock.GetUtcNow();
            var live = await db.AgentConnections.AsNoTracking()
                .Where(c => c.UserId == userId && c.ClientId == McpGatewayClient.ClientId && c.RevokedAt == null)
                .SingleOrDefaultAsync();
            if (live != null)
            {
                return ToView(live, now);
            }
            var revokedCount = await db.AgentConnections.AsNoTracking()
                .CountAsync(c => c.UserId == userId && c.ClientId == McpGatewayClient.ClientId && c.RevokedAt != null);
            var connection = new AgentConnection
            {
                Id = McpGatewayConnectionIds.ForUser(userId, revokedCount),
                UserId = userId,
                ClientId = McpGatewayClient.ClientId,
                ClientName = McpGatewayClient.ClientName,
                ClientSite = McpGatewayClient.ClientSite,
                Scope = McpGatewayClient.Scope,
                ConnectedAt = now,
                RefreshExpiresAt = now + OAuthLifetimes.RefreshToken,
            };
            try
            {
                db.AgentConnections.Add(connection);
                EnsureOnlyPendingGatewayConnectionInsert(connection);
                await db.SaveChangesAsync();
                return ToView(connection, now);
            }
            catch (DbUpdateException exception) when (exception.IsUniqueViolation())
            {
                db.Entry(connection).State = EntityState.Detached;
                var afterViolation = clock.GetUtcNow();
                var liveAfterViolation = await db.AgentConnections.AsNoTracking()
                    .Where(c => c.UserId == userId && c.ClientId == McpGatewayClient.ClientId && c.RevokedAt == null)
                    .SingleOrDefaultAsync();
                if (liveAfterViolation != null)
                {
                    return ToView(liveAfterViolation, afterViolation);
                }
                var row = await db.AgentConnections.AsNoTracking().SingleOrDefaultAsync(c => c.Id == connection.Id);
                if (row is { RevokedAt: not null, UserId: var rowUserId, ClientId: var rowClientId }
                    && rowUserId == userId && rowClientId == McpGatewayClient.ClientId)
                {
                    continue;
                }
                logger.LogError(exception, "Unique violation on MCP gateway connection insert with no usable row for user {UserId} and id {ConnectionId}.", userId, connection.Id);
                throw new GatewayConnectionUnavailableException();
            }
            catch (DbUpdateException exception)
            {
                db.Entry(connection).State = EntityState.Detached;
                logger.LogError(exception, "Could not save the MCP gateway connection.");
                throw new GatewayConnectionUnavailableException();
            }
        }
        throw new GatewayConnectionUnavailableException();
    }

    private async Task EnsureGatewayClientAsync()
    {
        if (await db.OAuthClients.AsNoTracking().AnyAsync(c => c.ClientId == McpGatewayClient.ClientId))
        {
            return;
        }
        var client = new OAuthClientRow
        {
            ClientId = McpGatewayClient.ClientId,
            ClientName = McpGatewayClient.ClientName,
            ClientUri = null,
            RedirectUrisJson = "[]",
            CreatedAt = clock.GetUtcNow(),
        };
        try
        {
            db.OAuthClients.Add(client);
            EnsureOnlyPendingGatewayClientInsert(client);
            await db.SaveChangesAsync();
        }
        catch (DbUpdateException exception) when (exception.IsUniqueViolation())
        {
            db.Entry(client).State = EntityState.Detached;
            var row = await db.OAuthClients.AsNoTracking().SingleOrDefaultAsync(c => c.ClientId == McpGatewayClient.ClientId);
            if (row is { ClientId: var rowClientId } && rowClientId == McpGatewayClient.ClientId)
            {
                return;
            }
            logger.LogError(exception, "Unique violation on MCP gateway OAuth client insert with no reserved client row.");
            throw new GatewayConnectionUnavailableException();
        }
        catch (DbUpdateException exception)
        {
            db.Entry(client).State = EntityState.Detached;
            logger.LogError(exception, "Could not save the MCP gateway OAuth client.");
            throw new GatewayConnectionUnavailableException();
        }
    }

    private void EnsureNoPendingChanges()
    {
        if (db.ChangeTracker.Entries().Any(entry => entry.State is EntityState.Added or EntityState.Modified or EntityState.Deleted))
        {
            throw new InvalidOperationException("GetOrCreateGatewayAsync requires a clean DbContext.");
        }
    }

    private void EnsureOnlyPendingGatewayConnectionInsert(AgentConnection connection)
    {
        var pending = db.ChangeTracker.Entries()
            .Where(entry => entry.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
            .ToList();
        if (pending.Count != 1
            || pending[0].State != EntityState.Added
            || !ReferenceEquals(pending[0].Entity, connection))
        {
            throw new InvalidOperationException("The MCP gateway connection insert must be the only pending change.");
        }
    }

    private void EnsureOnlyPendingGatewayClientInsert(OAuthClientRow client)
    {
        var pending = db.ChangeTracker.Entries()
            .Where(entry => entry.State is EntityState.Added or EntityState.Modified or EntityState.Deleted)
            .ToList();
        if (pending.Count != 1
            || pending[0].State != EntityState.Added
            || !ReferenceEquals(pending[0].Entity, client))
        {
            throw new InvalidOperationException("The MCP gateway OAuth client insert must be the only pending change.");
        }
    }

    private async Task<int> RevokeWhereAsync(System.Linq.Expressions.Expression<Func<AgentConnection, bool>> which, DateTimeOffset now)
    {
        var ids = db.AgentConnections.Where(which).Select(c => c.Id);
        await db.AgentTokens.Where(t => t.RevokedAt == null && ids.Contains(t.ConnectionId)).ExecuteUpdateAsync(set => set.SetProperty(t => t.RevokedAt, now));
        return await db.AgentConnections.Where(which).ExecuteUpdateAsync(set => set.SetProperty(c => c.RevokedAt, now));
    }

    private static AgentConnectionView ToView(AgentConnection c, DateTimeOffset now)
        => new(c.Id, c.ClientId, c.ClientName, c.ClientSite, c.Scope, c.ConnectedAt, c.LastUsedAt,
            c.RefreshExpiresAt > now ? AgentConnectionState.Active : AgentConnectionState.Expired);
}