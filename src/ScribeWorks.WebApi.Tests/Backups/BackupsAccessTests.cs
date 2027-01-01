using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Tests.Agents;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.DeviceSessions;

namespace ScribeWorks.WebApi.Tests.Backups;

// K7: who may call. Only the status is looked at, so these hold whatever the routes answer an admin with.
[TestFixture]
public class BackupsAccessTests : DeviceSignInFixture
{
    private static readonly (HttpMethod Method, string Path, Func<JsonNode>? Body)[] ROUTES =
    [
        (HttpMethod.Get, "", null),
        (HttpMethod.Put, "/settings", () => Golden.Load("backups/settings-request.json")),
        (HttpMethod.Post, "/test", FolderTest),
        (HttpMethod.Post, "/run", null),
        (HttpMethod.Get, "/schedule-preview?cron=0%202%20*%20*%20*", null),
    ];

    // A folder that isn't there, so that an admin's connection test never leaves this machine.
    private static JsonNode FolderTest()
    {
        var test = Golden.Load("backups/test-request.json");
        test["provider"] = "folder";
        test["folderPath"] = Path.Combine(Path.GetTempPath(), $"scribe-works-no-such-folder-{Guid.NewGuid():N}");
        foreach (var field in new[] { "bucket", "region", "prefix", "accessKeyId", "secretKey" })
        {
            test[field] = null;
        }

        return test;
    }

    [Test]
    public async Task EveryRoute_WhenNotAdmin_ShouldAnswer403()
    {
        using var client = ClientFor(await TestUsers.ApprovedAsync("not-admin@example.test"));

        var answers = await EveryRouteAsync(client);

        answers.ShouldAllBe(answer => answer.Status == HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task EveryRoute_WhenSignedOut_ShouldAnswer401()
    {
        var answers = await EveryRouteAsync(AnonymousClient);

        answers.ShouldAllBe(answer => answer.Status == HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task EveryRoute_WhenWaitingForApproval_ShouldAnswer403()
    {
        using var client = ClientFor(await TestUsers.PendingAsync("waiting@example.test"));

        var answers = await EveryRouteAsync(client);

        answers.ShouldAllBe(answer => answer.Status == HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task EveryRoute_WhenAnAdminsPhone_ShouldLetItIn()
    {
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(Client)));

        var answers = await EveryRouteAsync(phone);

        answers.ShouldAllBe(answer => answer.Status != HttpStatusCode.Unauthorized && answer.Status != HttpStatusCode.Forbidden
            && answer.Status != HttpStatusCode.NotFound);
    }

    [Test]
    public async Task EveryRoute_WhenAnotherPersonsPhone_ShouldAnswer403()
    {
        using var person = ClientFor(await TestUsers.ApprovedAsync("phone-owner@example.test"));
        using var phone = PhoneWith(SecretOf(await SignInPhoneAsync(person)));

        var answers = await EveryRouteAsync(phone);

        answers.ShouldAllBe(answer => answer.Status == HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task EveryRoute_WhenAnAgentToken_ShouldAnswer401()
    {
        var (_, token, _) = await AgentConnectionsHelper.ConnectAsync(this, ADMIN_EMAIL, "Agent", "agent.example.com", "read");
        using var agent = Factory.CreateClient();
        agent.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Bearer", token);

        var answers = await EveryRouteAsync(agent);

        answers.ShouldAllBe(answer => answer.Status == HttpStatusCode.Unauthorized);
    }

    private static async Task<List<(string Route, HttpStatusCode Status)>> EveryRouteAsync(HttpClient client)
    {
        var answers = new List<(string Route, HttpStatusCode Status)>();
        foreach (var route in ROUTES)
        {
            var response = await SendAsync(client, route);
            answers.Add(($"{route.Method} {route.Path}", response.StatusCode));
        }

        return answers;
    }

    private static Task<HttpResponseMessage> SendAsync(HttpClient client, (HttpMethod Method, string Path, Func<JsonNode>? Body) route)
    {
        var request = new HttpRequestMessage(route.Method, $"/api/admin/backups{route.Path}")
        {
            Content = route.Body == null ? null : JsonContent.Create(route.Body()),
        };
        return client.SendAsync(request);
    }
}
