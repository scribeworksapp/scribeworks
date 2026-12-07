using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Infrastructure.Identity;
using ScribeWorks.WebApi.Tests.Auth;
using ScribeWorks.WebApi.Tests.Support;

namespace ScribeWorks.WebApi.Tests.Identity;

[TestFixture]
public class SessionKeysTests : ApiTestFixture
{
    [Test]
    public async Task Cookie_WhenHostSharesTheDataFolder_ShouldBeAccepted()
    {
        var cookie = await SessionCookieAsync();
        using var restarted = TestAppFactory.Create(DbPath, ADMIN_EMAIL, Clock);
        using var client = restarted.CreateClient();

        var me = await MeAsync(client, cookie);

        me["signedIn"]!.GetValue<bool>().ShouldBeTrue();
        me["email"]!.GetValue<string>().ShouldBe("session-keys@example.test");
    }

    [Test]
    [SqliteOnly("Postgres keeps data-protection keys in the database, not beside SCRIBEWORKS_DB_PATH.")]
    public async Task Keys_WhenCookieIssued_ShouldBeKeptNextToTheDatabase()
    {
        await SessionCookieAsync();

        Directory.GetFiles(DataProtectionSetup.KeysFolderOf(DbPath), "key-*.xml").ShouldNotBeEmpty();
    }

    private async Task<string> SessionCookieAsync()
    {
        await TestUsers.ApprovedAsync("session-keys@example.test");
        using var request = new HttpRequestMessage(HttpMethod.Post, "/api/probes/session-cookie");
        request.Headers.Add(TestAuthHandler.HEADER, "session-keys@example.test");
        var response = await Factory.CreateClient().SendAsync(request);
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return response.Headers.GetValues("Set-Cookie").Single(c => c.StartsWith($"{AuthSetup.SESSION_COOKIE}=")).Split(';')[0];
    }

    private static async Task<JsonNode> MeAsync(HttpClient client, string cookie)
    {
        client.DefaultRequestHeaders.Add("Cookie", cookie);
        var response = await client.GetAsync("/api/me");
        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        return (await response.Content.ReadFromJsonAsync<JsonNode>())!;
    }
}
