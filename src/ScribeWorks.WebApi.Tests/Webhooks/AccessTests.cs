using System.Net;
using System.Net.Http.Json;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Infrastructure;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// Who may reach which webhook route (H0), and the webhooks field of the recording page. The services behind most routes are
// stubs here, so these tests only look at sign-in, access and not-found replies, which the stubs already give.
[TestFixture]
public class AccessTests : WebhooksFixture
{
    private const string ID = "wh_AAAAAA";

    private static readonly object Input = new WebhookInputRequest("Hook", "https://receiver.example.test/hook", "user", ["transcript.ready"], false, true);

    [TestCase("GET", "/api/webhooks")]
    [TestCase("GET", "/api/webhooks/new")]
    [TestCase("GET", "/api/webhooks/summary")]
    [TestCase("GET", "/api/webhooks/notices")]
    [TestCase("POST", "/api/webhooks/notices/0b6f3a52-6c1e-4d0b-9a77-2f5f1c8e4d11/seen")]
    [TestCase("GET", "/api/server-webhooks")]
    [TestCase("GET", "/api/webhooks/" + ID)]
    [TestCase("POST", "/api/webhooks")]
    [TestCase("PATCH", "/api/webhooks/" + ID)]
    [TestCase("DELETE", "/api/webhooks/" + ID)]
    [TestCase("POST", "/api/webhooks/" + ID + "/secret")]
    [TestCase("POST", "/api/webhooks/" + ID + "/turn-on")]
    [TestCase("POST", "/api/webhooks/" + ID + "/test")]
    [TestCase("POST", "/api/webhooks/" + ID + "/retry-now")]
    [TestCase("GET", "/api/webhooks/" + ID + "/deliveries")]
    [TestCase("GET", "/api/webhooks/" + ID + "/deliveries/msg_0000000000000000")]
    [TestCase("POST", "/api/webhooks/" + ID + "/deliveries/msg_0000000000000000/redeliver")]
    [TestCase("PUT", "/api/recordings/0b6f3a52-6c1e-4d0b-9a77-2f5f1c8e4d11/webhooks")]
    public async Task AnyWebhookRoute_WhenSignedOut_ShouldBe401(string method, string url)
    {
        var request = new HttpRequestMessage(new HttpMethod(method), url) { Content = JsonContent.Create(new { }) };

        (await AnonymousClient.SendAsync(request)).StatusCode.ShouldBe(HttpStatusCode.Unauthorized);
    }

    [Test]
    public async Task Find_WhenSomeoneElsesPersonalWebhook_ShouldBe404()
    {
        var owner = await TestUsers.ApprovedAsync("access-owner@example.test");
        var other = await TestUsers.ApprovedAsync("access-other@example.test");
        var id = await Kit.SeedWebhookAsync(owner);

        (await NotNotFoundRoutesAsync(ClientFor(other), id)).ShouldBeEmpty();
        (await NotNotFoundRoutesAsync(Client, id)).ShouldBeEmpty();
    }

    [Test]
    public async Task Find_WhenServerWebhookAndNotAdmin_ShouldBe404()
    {
        var person = await TestUsers.ApprovedAsync("access-member@example.test");
        var id = await Kit.SeedWebhookAsync(await TestUsers.AdminAsync(), w => w.Scope = WebhookScope.Server);

        (await NotNotFoundRoutesAsync(ClientFor(person), id)).ShouldBeEmpty();
    }

    [Test]
    public async Task Find_WhenDeleted_ShouldBe404()
    {
        var owner = await TestUsers.ApprovedAsync("access-deleted@example.test");
        var id = await Kit.SeedWebhookAsync(owner, w => w.DeletedAt = Clock.GetUtcNow());

        (await NotNotFoundRoutesAsync(ClientFor(owner), id)).ShouldBeEmpty();
    }

    [Test]
    public async Task ServerList_WhenNotAdmin_ShouldBe403()
    {
        var person = await TestUsers.ApprovedAsync("access-not-admin@example.test");

        (await ClientFor(person).GetAsync("/api/server-webhooks")).StatusCode.ShouldBe(HttpStatusCode.Forbidden);
    }

    [Test]
    public async Task Notices_WhenNothingWasTurnedOff_ShouldBeEmpty()
    {
        var body = await JsonOf(await Client.GetAsync("/api/webhooks/notices"));

        ContractShape.AssertMatches(body, "webhooks/notices-empty.json");
        body!["notices"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task RecordingPage_WhenRead_ShouldCarrySendToWebhooks()
    {
        // The golden has audio filled in, so this recording has some.
        var id = await CreateAsync(Client, NewRequest("webhooks-page-on"));
        await PutAudioAsync(Client, id, new byte[2048]);

        var body = await JsonOf(await Client.GetAsync($"/api/recordings/{id}"));

        ContractShape.AssertMatches(body, "recordings/recording-page.json");
        body!["webhooks"]!["sendToWebhooks"]!.GetValue<bool>().ShouldBeTrue();
    }

    [Test]
    public async Task RecordingPage_WhenOptedOut_ShouldShowTheSwitchOff()
    {
        var id = await CreateAsync(Client, NewRequest("webhooks-page-off"));
        await Kit.SetSendToWebhooksAsync(id, false);

        var body = await JsonOf(await Client.GetAsync($"/api/recordings/{id}"));

        body!["webhooks"]!["sendToWebhooks"]!.GetValue<bool>().ShouldBeFalse();
    }

    [Test]
    public async Task Create_WhenSendToWebhooksIsFalse_ShouldStoreIt()
    {
        var id = await CreateAsync(Client, NewRequest("webhooks-create-off") with { SendToWebhooks = false });

        var body = await JsonOf(await Client.GetAsync($"/api/recordings/{id}"));

        body!["webhooks"]!["sendToWebhooks"]!.GetValue<bool>().ShouldBeFalse();
    }

    // The routes that name this webhook and do not answer 404 with the H0 sentence, whatever the verb; empty when all do.
    private static async Task<List<string>> NotNotFoundRoutesAsync(HttpClient client, string id)
    {
        (string Method, string Url)[] routes =
        [
            ("GET", $"/api/webhooks/{id}"),
            ("PATCH", $"/api/webhooks/{id}"),
            ("DELETE", $"/api/webhooks/{id}"),
            ("POST", $"/api/webhooks/{id}/secret"),
            ("POST", $"/api/webhooks/{id}/turn-on"),
            ("POST", $"/api/webhooks/{id}/test"),
            ("POST", $"/api/webhooks/{id}/retry-now"),
            ("GET", $"/api/webhooks/{id}/deliveries"),
            ("GET", $"/api/webhooks/{id}/deliveries/msg_0000000000000000"),
            ("POST", $"/api/webhooks/{id}/deliveries/msg_0000000000000000/redeliver"),
        ];
        var problems = new List<string>();
        foreach (var (method, url) in routes)
        {
            var request = new HttpRequestMessage(new HttpMethod(method), url) { Content = JsonContent.Create(BodyFor(method, url)) };
            var response = await client.SendAsync(request);
            var error = response.StatusCode == HttpStatusCode.NotFound ? (await response.Content.ReadFromJsonAsync<ErrorResponse>())?.Error : null;
            if (error != "Webhook not found.")
            {
                problems.Add($"{method} {url}: {(int)response.StatusCode} {error}");
            }
        }
        return problems;
    }

    private static object BodyFor(string method, string url) => (method, url) switch
    {
        ("POST", _) when url.EndsWith("/secret") => new RotateSecretRequest(false),
        ("POST", _) when url.EndsWith("/test") => new TestEventRequest("transcript.ready"),
        _ => Input,
    };
}
