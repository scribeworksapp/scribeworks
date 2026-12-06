using Agoda.IoC.Core;
using Microsoft.EntityFrameworkCore;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Agents.Connections;
using ScribeWorks.WebApi.Features.Agents.OAuth.Data;

namespace ScribeWorks.WebApi.Features.Agents.OAuth.Stores;

// Authorization codes. Stored by hash, single use, alive for OAuthLifetimes.Code, and bound to the client, redirect URI,
// PKCE challenge (S256), resource and connection they were issued for. Issuing one deletes every expired code. A code that
// is presented again after it was redeemed revokes its connection (RFC 6749 4.1.2).
public interface IOAuthCodes
{
    // Returns the code to put on the redirect.
    Task<string> IssueAsync(string clientId, Guid userId, Guid connectionId, string redirectUri, string codeChallenge, string scope, string resource);

    // Atomic. Any redeem of a live code spends it, even one that then fails a check, so a second attempt always gets null.
    // Null when the code is unknown, expired or spent, or the client, redirect URI, verifier or resource doesn't match.
    Task<CodeGrant?> RedeemAsync(string code, string clientId, string redirectUri, string codeVerifier, string resource);
}

// One OAuthCodeRow each, found by the code's hash. The code itself is never stored.
[RegisterPerRequest(For = typeof(IOAuthCodes))]
public sealed class OAuthCodes(AppDbContext db, IAgentConnections connections, TimeProvider clock) : IOAuthCodes
{
    public async Task<string> IssueAsync(string clientId, Guid userId, Guid connectionId, string redirectUri, string codeChallenge, string scope, string resource)
    {
        var now = clock.GetUtcNow();
        await db.OAuthCodes.Where(c => c.ExpiresAt <= now).ExecuteDeleteAsync();
        var code = OAuthSecrets.New();
        db.OAuthCodes.Add(new OAuthCodeRow
        {
            CodeHash = OAuthSecrets.Hash(code),
            ClientId = clientId,
            UserId = userId,
            ConnectionId = connectionId,
            RedirectUri = redirectUri,
            CodeChallenge = codeChallenge,
            Scope = scope,
            Resource = resource,
            ExpiresAt = now + OAuthLifetimes.Code,
        });
        await db.SaveChangesAsync();
        return code;
    }

    // One conditional update spends the code, so of any number of parallel attempts exactly one gets past it. The bindings
    // are checked after the spend, so an attempt that fails them still uses the code up.
    public async Task<CodeGrant?> RedeemAsync(string code, string clientId, string redirectUri, string codeVerifier, string resource)
    {
        var now = clock.GetUtcNow();
        var hash = OAuthSecrets.Hash(code);
        var spent = await db.OAuthCodes
            .Where(c => c.CodeHash == hash && c.RedeemedAt == null && c.ExpiresAt > now)
            .ExecuteUpdateAsync(set => set.SetProperty(c => c.RedeemedAt, now));
        if (spent != 1)
        {
            await RevokeConnectionOfRedeemedAsync(hash);
            return null;
        }
        var row = await db.OAuthCodes.AsNoTracking().SingleAsync(c => c.CodeHash == hash);
        var matches = row.ClientId == clientId
            && row.RedirectUri == redirectUri
            && row.Resource == resource
            && OAuthSecrets.VerifierMatches(codeVerifier, row.CodeChallenge);
        return matches ? new CodeGrant(row.ClientId, row.UserId, row.ConnectionId, row.Scope, row.Resource) : null;
    }

    // RFC 6749 section 4.1.2: a code that is presented again after it was redeemed ends the connection it was issued for,
    // and with it the tokens. An unknown or merely expired code has nothing to revoke.
    private async Task RevokeConnectionOfRedeemedAsync(string hash)
    {
        var connectionId = await db.OAuthCodes.AsNoTracking()
            .Where(c => c.CodeHash == hash && c.RedeemedAt != null)
            .Select(c => (Guid?)c.ConnectionId)
            .SingleOrDefaultAsync();
        if (connectionId is { } id)
        {
            await connections.RevokeConnectionAsync(id);
        }
    }
}
