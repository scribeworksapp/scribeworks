using System.Linq.Expressions;
using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.OAuth.Data;

namespace ScribeWorks.WebApi.Features.Agents.OAuth.Stores;

// Authorize requests between GET /oauth/authorize and the person's answer on the consent screen. A request lives
// OAuthLifetimes.Request and is used once. Adding one deletes every expired request, so anonymous authorize calls can't pile up.
public interface IOAuthRequests
{
    // Returns the request id the consent screen posts back.
    Task<string> CreateAsync(PendingAuthorization pending);

    // Reads a request without consuming it, for the consent screen. Null in exactly the cases ConsumeAsync returns null.
    Task<PendingAuthorization?> FindAsync(string requestId);

    // Atomic and single use. Null when the id is unknown, expired or already consumed.
    Task<PendingAuthorization?> ConsumeAsync(string requestId);
}

// One OAuthRequestRow each. The id is stored as it is, not hashed: it only identifies the request, and consuming it takes
// a signed-in, approved person pressing Allow.
[RegisterPerRequest(For = typeof(IOAuthRequests))]
public sealed class OAuthRequests(AppDbContext db, TimeProvider clock) : IOAuthRequests
{
    public async Task<string> CreateAsync(PendingAuthorization pending)
    {
        var now = clock.GetUtcNow();
        await db.OAuthRequests.Where(r => r.ExpiresAt <= now).ExecuteDeleteAsync();
        var row = new OAuthRequestRow
        {
            Id = OAuthSecrets.New(),
            ClientId = pending.ClientId,
            RedirectUri = pending.RedirectUri,
            State = pending.State,
            CodeChallenge = pending.CodeChallenge,
            Scope = pending.Scope,
            Resource = pending.Resource,
            ExpiresAt = now + OAuthLifetimes.Request,
        };
        db.OAuthRequests.Add(row);
        await db.SaveChangesAsync();
        return row.Id;
    }

    public async Task<PendingAuthorization?> FindAsync(string requestId)
    {
        var row = await db.OAuthRequests.AsNoTracking().Where(Open(requestId, clock.GetUtcNow())).SingleOrDefaultAsync();
        return row == null ? null : ToPending(row);
    }

    // One conditional update consumes the request: of any number of parallel attempts, exactly one changes the row.
    public async Task<PendingAuthorization?> ConsumeAsync(string requestId)
    {
        var now = clock.GetUtcNow();
        var consumed = await db.OAuthRequests.Where(Open(requestId, now)).ExecuteUpdateAsync(set => set.SetProperty(r => r.ConsumedAt, now));
        if (consumed != 1)
        {
            return null;
        }
        return ToPending(await db.OAuthRequests.AsNoTracking().SingleAsync(r => r.Id == requestId));
    }

    // The one rule for a request that can still be shown or answered: this id, not consumed, not expired.
    private static Expression<Func<OAuthRequestRow, bool>> Open(string requestId, DateTimeOffset now)
        => r => r.Id == requestId && r.ConsumedAt == null && r.ExpiresAt > now;

    private static PendingAuthorization ToPending(OAuthRequestRow row)
        => new(row.ClientId, row.RedirectUri, row.State, row.CodeChallenge, row.Scope, row.Resource);
}
