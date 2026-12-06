using System.Text;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Tests.Support;
using ScribeWorks.WebApi.Features.Agents.OAuth.Stores;

namespace ScribeWorks.WebApi.Tests.Agents.Data;

// The request, code and client stores (ported from SlideWorks' store contract tests). They read the database file and the
// store tables directly, which is the documented exception for store tests.
[TestFixture]
public class OAuthStoresTests : AgentsDataFixture
{
    private const string REDIRECT = "https://claude.ai/oauth/callback";

    // RFC 7636 appendix B's pair.
    private const string VERIFIER = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";

    private const string CHALLENGE = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM";

    [Test]
    public async Task Requests_WhenAdded_ShouldPurgeExpiredOnes()
    {
        var client = await RegisterClientAsync();
        var stale = await AddRequestAsync(client.ClientId);
        Clock.Advance(OAuthLifetimes.Request + TimeSpan.FromSeconds(1));

        var fresh = await AddRequestAsync(client.ClientId);

        (await UseAsync<AppDbContext, int>(db => db.OAuthRequests.CountAsync(r => r.Id == stale))).ShouldBe(0);
        (await UseAsync<IOAuthRequests, PendingAuthorization?>(r => r.FindAsync(fresh))).ShouldNotBeNull();
        (await UseAsync<IOAuthRequests, PendingAuthorization?>(r => r.FindAsync(stale))).ShouldBeNull();
    }

    [Test]
    public async Task Requests_WhenConsumed_ShouldBeUsableOnce()
    {
        var client = await RegisterClientAsync();
        var id = await AddRequestAsync(client.ClientId);

        var first = await UseAsync<IOAuthRequests, PendingAuthorization?>(r => r.ConsumeAsync(id));
        var second = await UseAsync<IOAuthRequests, PendingAuthorization?>(r => r.ConsumeAsync(id));

        first.ShouldNotBeNull().RedirectUri.ShouldBe(REDIRECT);
        second.ShouldBeNull();
        (await UseAsync<IOAuthRequests, PendingAuthorization?>(r => r.FindAsync(id))).ShouldBeNull();
    }

    [Test]
    public async Task Codes_WhenIssued_ShouldPurgeExpiredOnes()
    {
        var (client, userId, connectionId) = await ConnectedClientAsync("codes-purge@example.test");
        var stale = await IssueCodeAsync(client.ClientId, userId, connectionId);
        Clock.Advance(OAuthLifetimes.Code + TimeSpan.FromSeconds(1));

        await IssueCodeAsync(client.ClientId, userId, connectionId);

        (await UseAsync<AppDbContext, int>(db => db.OAuthCodes.CountAsync())).ShouldBe(1);
        (await Redeem(stale, client.ClientId)).ShouldBeNull();
    }

    [Test]
    public async Task Codes_WhenRedeemed_ShouldGrantOnceAndOnlyToTheirBindings()
    {
        var (client, userId, connectionId) = await ConnectedClientAsync("codes-redeem@example.test");
        var code = await IssueCodeAsync(client.ClientId, userId, connectionId);
        var wrongVerifier = await IssueCodeAsync(client.ClientId, userId, connectionId);
        var resource = await ResourceAsync();

        var wrong = await UseAsync<IOAuthCodes, CodeGrant?>(c => c.RedeemAsync(wrongVerifier, client.ClientId, REDIRECT, new string('a', 43), resource));
        var grant = await Redeem(code, client.ClientId);
        var again = await Redeem(code, client.ClientId);

        grant.ShouldBe(new CodeGrant(client.ClientId, userId, connectionId, "read rename", resource));
        again.ShouldBeNull();
        wrong.ShouldBeNull();
        (await Redeem(wrongVerifier, client.ClientId)).ShouldBeNull();
    }

    [Test]
    public async Task Secrets_WhenStored_ShouldBeHashed()
    {
        const string EMAIL = "secrets@example.test";
        var (client, userId, connectionId) = await ConnectedClientAsync(EMAIL);
        var redeemedCode = await IssueCodeAsync(client.ClientId, userId, connectionId);
        var unusedCode = await IssueCodeAsync(client.ClientId, userId, connectionId);
        (await Redeem(redeemedCode, client.ClientId)).ShouldNotBeNull();
        var tokens = await UseAsync<IAgentTokens, AgentTokenPair>(t => t.IssueAsync(connectionId));
        var rotated = await UseAsync<IAgentTokens, AgentTokenPair?>(t => t.RefreshAsync(tokens.RefreshToken, client.ClientId));
        rotated.ShouldNotBeNull();

        var stored = await DatabaseBytesAsTextAsync();

        stored.Contains(EMAIL, StringComparison.Ordinal).ShouldBeTrue("control: the person's email should be in the database file read");
        var secrets = new Dictionary<string, string>
        {
            ["redeemed code"] = redeemedCode,
            ["unused code"] = unusedCode,
            ["first access token"] = tokens.AccessToken,
            ["first refresh token (used)"] = tokens.RefreshToken,
            ["rotated access token"] = rotated.AccessToken,
            ["rotated refresh token"] = rotated.RefreshToken,
        };
        secrets.Where(secret => stored.Contains(secret.Value, StringComparison.Ordinal)).Select(secret => secret.Key).ShouldBeEmpty();
        stored.Contains(OAuthSecrets.Hash(unusedCode), StringComparison.Ordinal).ShouldBeTrue("control: the code is kept by its hash");
        stored.Contains(OAuthSecrets.Hash(tokens.AccessToken), StringComparison.Ordinal).ShouldBeTrue("control: the token is kept by its hash");
    }

    private Task<OAuthClient> RegisterClientAsync()
        => UseAsync<IOAuthClients, OAuthClient>(c => c.RegisterAsync(new ClientRegistration("Claude", "https://claude.ai", [REDIRECT])));

    private async Task<string> AddRequestAsync(string clientId)
        => await UseAsync<IOAuthRequests, string>(r => r.CreateAsync(new PendingAuthorization(clientId, REDIRECT, "state-1", CHALLENGE, "read rename", "http://localhost/mcp")));

    private async Task<(OAuthClient Client, Guid UserId, Guid ConnectionId)> ConnectedClientAsync(string email)
    {
        var (connectionId, _, _) = await ConnectAsync(email);
        var userId = await UseAsync<Features.Accounts.IUserAccounts, Guid>(async accounts => (await accounts.SignInAsync(email, "x", null)).Id);
        var clientId = (await AgentConnectionsHelper.ListConnectionsAsync(this, email)).Single().ClientId;
        var client = (await UseAsync<IOAuthClients, OAuthClient?>(c => c.FindAsync(clientId)))!;
        return (client, userId, connectionId);
    }

    private async Task<string> IssueCodeAsync(string clientId, Guid userId, Guid connectionId)
    {
        var resource = await ResourceAsync();
        return await UseAsync<IOAuthCodes, string>(c => c.IssueAsync(clientId, userId, connectionId, REDIRECT, CHALLENGE, "read rename", resource));
    }

    private async Task<CodeGrant?> Redeem(string code, string clientId)
    {
        var resource = await ResourceAsync();
        return await UseAsync<IOAuthCodes, CodeGrant?>(c => c.RedeemAsync(code, clientId, REDIRECT, VERIFIER, resource));
    }

    // The database file and any journal beside it, byte for byte (Latin-1 keeps each byte as one char), so a secret stored
    // as text in any table shows up as its ASCII bytes.
    private async Task<string> DatabaseBytesAsTextAsync()
    {
        if (TestPostgresDatabases.IsEnabled)
        {
            return await UseAsync<AppDbContext, string>(async db =>
            {
                var tables = await db.Database.SqlQueryRaw<string>(
                    """
                    SELECT table_name AS "Value"
                    FROM information_schema.tables
                    WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
                    ORDER BY table_name
                    """).ToListAsync();
                var text = new StringBuilder();
                foreach (var table in tables)
                {
                    if (!IsPublicBaseTableName(table))
                    {
                        throw new InvalidOperationException($"Unexpected table name from information_schema: {table}");
                    }

                    var quoted = "\"" + table.Replace("\"", "\"\"", StringComparison.Ordinal) + "\"";
                    var sql = "SELECT t::text AS \"Value\" FROM " + quoted + " AS t";
                    var rows = await db.Database.SqlQueryRaw<string>(sql).ToListAsync();
                    foreach (var row in rows)
                    {
                        text.Append(row);
                    }
                }

                return text.ToString();
            });
        }

        var dbPath = Factory.Services.GetRequiredService<IConfiguration>()["SCRIBEWORKS_DB_PATH"].ShouldNotBeNull();
        var text = new StringBuilder();
        foreach (var path in new[] { dbPath, $"{dbPath}-wal", $"{dbPath}-journal" }.Where(File.Exists))
        {
            await using var file = new FileStream(path, FileMode.Open, FileAccess.Read, FileShare.ReadWrite | FileShare.Delete);
            using var bytes = new MemoryStream();
            await file.CopyToAsync(bytes);
            text.Append(Encoding.Latin1.GetString(bytes.ToArray()));
        }
        return text.ToString();
    }

    private static bool IsPublicBaseTableName(string name)
    {
        if (name.Length is 0 or > 63)
        {
            return false;
        }

        for (var i = 0; i < name.Length; i++)
        {
            var c = name[i];
            var ok = i == 0
                ? c is >= 'a' and <= 'z' or >= 'A' and <= 'Z' or '_'
                : c is >= 'a' and <= 'z' or >= 'A' and <= 'Z' or >= '0' and <= '9' or '_';
            if (!ok)
            {
                return false;
            }
        }

        return true;
    }
}
