using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Accounts;
using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Features.Agents.OAuth.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Infrastructure.Mcp;

namespace ScribeWorks.WebApi.Features.Agents.OAuth.Stores;

// Access and refresh tokens of a connection, stored by hash. Every refresh stays in its connection.
public interface IAgentTokens
{
    // An access token (OAuthLifetimes.AccessToken) and a refresh token (OAuthLifetimes.RefreshToken) for the connection,
    // with the connection's scope. NotFoundException for an unknown or revoked connection.
    Task<AgentTokenPair> IssueAsync(Guid connectionId);

    // Null unless the access token is known, live, unrevoked and for this resource (IPublicUrls.Mcp), its connection is not
    // revoked and its person is Approved (S14).
    Task<AgentPrincipal?> ValidateAsync(string accessToken, string resource);

    // Atomic. Marks the refresh token used and issues a new pair in its connection, which also starts its refresh expiry
    // again. Null when the token is unknown, expired, revoked, not a refresh token or another client's, or its person is not
    // Approved (nothing changes then, so re-approval makes it work again). A refresh token that was already used is a
    // replay: its connection is revoked, and the result is null.
    Task<AgentTokenPair?> RefreshAsync(string refreshToken, string clientId);

    // Revokes the connection of the access or refresh token. An unknown token is ignored.
    Task RevokeAsync(string token);

    // Stamps the connection's LastUsedAt, at most once a minute.
    Task TouchAsync(Guid connectionId);
}

[RegisterPerRequest(For = typeof(IAgentTokens))]
public sealed class AgentTokens(AppDbContext db, IAgentConnections connections, IPublicUrls urls, TimeProvider clock) : IAgentTokens
{
    private static readonly TimeSpan TouchInterval = TimeSpan.FromMinutes(1);

    public async Task<AgentTokenPair> IssueAsync(Guid connectionId)
    {
        var scope = await db.AgentConnections.AsNoTracking()
            .Where(c => c.Id == connectionId && c.RevokedAt == null)
            .Select(c => c.Scope)
            .SingleOrDefaultAsync() ?? throw new NotFoundException("connection_not_found");
        var pair = AddPair(connectionId, scope);
        await ExtendRefreshAsync(connectionId);
        await db.SaveChangesAsync();
        return pair;
    }

    public async Task<AgentPrincipal?> ValidateAsync(string accessToken, string resource)
    {
        if (resource != urls.Mcp)
        {
            return null;
        }
        var now = clock.GetUtcNow();
        var hash = OAuthSecrets.Hash(accessToken);
        return await (
                from token in db.AgentTokens.AsNoTracking()
                join connection in db.AgentConnections.AsNoTracking() on token.ConnectionId equals connection.Id
                join user in db.Users.AsNoTracking() on connection.UserId equals user.Id
                where token.Hash == hash
                    && token.Kind == AgentTokenKind.Access
                    && token.RevokedAt == null
                    && token.ExpiresAt > now
                    && connection.RevokedAt == null
                    && user.State == UserState.Approved
                select new AgentPrincipal(user.Id, connection.Id, connection.ClientName, connection.Scope))
            .SingleOrDefaultAsync();
    }

    // The use mark only lands while the token is a live, unused refresh token of this client whose connection is live and
    // whose person is Approved, all in one statement, so a revoke or a rejection that races the refresh can't leave a new
    // pair behind. When the mark misses, the row says why: only a replay by an approved person revokes.
    public async Task<AgentTokenPair?> RefreshAsync(string refreshToken, string clientId)
    {
        var now = clock.GetUtcNow();
        var hash = OAuthSecrets.Hash(refreshToken);
        await using var transaction = await db.Database.BeginTransactionAsync();
        var marked = await db.AgentTokens
            .Where(t => t.Hash == hash && t.Kind == AgentTokenKind.Refresh && t.RevokedAt == null && t.UsedAt == null && t.ExpiresAt > now
                && db.AgentConnections.Any(c => c.Id == t.ConnectionId && c.ClientId == clientId && c.RevokedAt == null
                    && db.Users.Any(u => u.Id == c.UserId && u.State == UserState.Approved)))
            .ExecuteUpdateAsync(set => set.SetProperty(t => t.UsedAt, now));
        if (marked == 1)
        {
            var used = await db.AgentTokens.AsNoTracking().SingleAsync(t => t.Hash == hash);
            var scope = await db.AgentConnections.AsNoTracking().Where(c => c.Id == used.ConnectionId).Select(c => c.Scope).SingleAsync();
            var pair = AddPair(used.ConnectionId, scope);
            await ExtendRefreshAsync(used.ConnectionId);
            await db.SaveChangesAsync();
            await transaction.CommitAsync();
            return pair;
        }
        var replayed = await db.AgentTokens.AsNoTracking()
            .Where(t => t.Hash == hash && t.Kind == AgentTokenKind.Refresh && t.RevokedAt == null && t.UsedAt != null && t.ExpiresAt > now
                && db.AgentConnections.Any(c => c.Id == t.ConnectionId && c.ClientId == clientId && c.RevokedAt == null
                    && db.Users.Any(u => u.Id == c.UserId && u.State == UserState.Approved)))
            .Select(t => (Guid?)t.ConnectionId)
            .SingleOrDefaultAsync();
        if (replayed is { } connectionId)
        {
            await connections.RevokeConnectionAsync(connectionId);
        }
        await transaction.CommitAsync();
        return null;
    }

    public async Task RevokeAsync(string token)
    {
        var hash = OAuthSecrets.Hash(token);
        var connectionId = await db.AgentTokens.AsNoTracking().Where(t => t.Hash == hash).Select(t => (Guid?)t.ConnectionId).SingleOrDefaultAsync();
        if (connectionId != null)
        {
            await connections.RevokeConnectionAsync(connectionId.Value);
        }
    }

    // The condition re-checks the stamp, so parallel requests that all saw it stale write once.
    public async Task TouchAsync(Guid connectionId)
    {
        var now = clock.GetUtcNow();
        var stale = now - TouchInterval;
        var touched = await db.AgentConnections
            .Where(c => c.Id == connectionId && (c.LastUsedAt == null || c.LastUsedAt <= stale))
            .ExecuteUpdateAsync(set => set.SetProperty(c => c.LastUsedAt, now));
        if (touched > 0)
        {
            var until = now + OAuthLifetimes.RefreshToken;
            await db.AgentConnections
                .Where(c => c.Id == connectionId && c.ClientId == McpGatewayClient.ClientId)
                .ExecuteUpdateAsync(set => set.SetProperty(c => c.RefreshExpiresAt, until));
        }
    }

    // The refresh token's expiry is the connection's, so S13 can say when sign-in ran out.
    private Task<int> ExtendRefreshAsync(Guid connectionId)
    {
        var until = clock.GetUtcNow() + OAuthLifetimes.RefreshToken;
        return db.AgentConnections.Where(c => c.Id == connectionId).ExecuteUpdateAsync(set => set.SetProperty(c => c.RefreshExpiresAt, until));
    }

    // Adds an access and a refresh token to the connection; the caller saves.
    private AgentTokenPair AddPair(Guid connectionId, string scope)
    {
        var now = clock.GetUtcNow();
        var access = Add(AgentTokenKind.Access, now + OAuthLifetimes.AccessToken);
        var refresh = Add(AgentTokenKind.Refresh, now + OAuthLifetimes.RefreshToken);
        return new AgentTokenPair(access, refresh, (int)OAuthLifetimes.AccessToken.TotalSeconds, scope);

        string Add(AgentTokenKind kind, DateTimeOffset expiresAt)
        {
            var token = OAuthSecrets.New();
            db.AgentTokens.Add(new AgentTokenRow { Id = Guid.NewGuid(), ConnectionId = connectionId, Kind = kind, Hash = OAuthSecrets.Hash(token), ExpiresAt = expiresAt });
            return token;
        }
    }
}
