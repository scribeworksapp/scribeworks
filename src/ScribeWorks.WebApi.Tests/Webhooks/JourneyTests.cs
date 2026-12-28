using System.Net;
using System.Net.Http.Json;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json.Nodes;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using ScribeWorks.WebApi.Data;
using ScribeWorks.WebApi.Features.Cleanup.Pipeline;
using ScribeWorks.WebApi.Features.Recordings.Contracts;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Speakers.Data;
using ScribeWorks.WebApi.Features.Summaries.Engine;
using ScribeWorks.WebApi.Features.Summaries.Llm;
using ScribeWorks.WebApi.Features.Summaries.Pipeline;
using ScribeWorks.WebApi.Features.Webhooks;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Tests.Ai.Kit;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Summaries.Pipeline;

namespace ScribeWorks.WebApi.Tests.Webhooks;

// Whole journeys through HTTP with the real parts: recordings, the event bus, the outlet, the sender, retries, the log, notices.
// Only the receiver and DNS are replaced (WebhooksFixture), so this is the first test of the path as one piece.
[TestFixture]
public class JourneyTests : WebhooksFixture
{
    private const string PUBLIC_URL = "https://scribe.example.test";

    private static readonly string[] TRANSCRIPT_READY = ["transcript.ready"];

    protected override Dictionary<string, string?> ExtraConfig
        => new(base.ExtraConfig) { ["SCRIBEWORKS_PUBLIC_URL"] = PUBLIC_URL };

    // Summaries and clean-up stay off until a test sets an endpoint, so the other journeys queue no jobs.
    private readonly FakeLlmSettings _llm = new();

    private readonly FakeJobRunner _summaries = new();

    // The fixture takes the real outlet out so seeded rows don't race; a journey needs it.
    protected override void Swap(IServiceCollection services)
    {
        services.WithWebhookOutlet();
        services.RemoveAll<ILlmSettings>();
        services.AddSingleton<ILlmSettings>(_llm);
        services.RemoveAll<ISummaryJobRunner>();
        services.AddSingleton<ISummaryJobRunner>(provider =>
        {
            _summaries.Services = provider;
            return _summaries;
        });
    }

    [SetUp]
    public async Task ResetJobs()
    {
        _llm.Setup = FakeLlmSettings.Default();
        await new AiKit(Factory.Services, Clock).ClearTasksAsync();
        _summaries.Release();
        await Factory.Services.GetRequiredService<SummaryWork>().WhenIdleAsync();
        await Factory.Services.GetRequiredService<CleanupWork>().WhenIdleAsync();
        _summaries.Reset();
    }

    // A recording long enough for a summary, uploaded with summaries and clean-up on.
    private async Task<Guid> UploadWithJobsAsync(HttpClient client)
    {
        _llm.Setup = FakeLlmSettings.Default();
        await new AiKit(Factory.Services, Clock).SetUpDefaultAsync();
        var text = string.Join(' ', Enumerable.Repeat("word", 120));
        return await CreateAsync(client, NewRequest($"jobs-{Guid.NewGuid():N}") with { Segments = [new SegmentInput(0, 4200, text)] });
    }

    private List<string> TypesSent(string url) => [.. Sent(url).Select(r => BodyOf(r)["type"]!.GetValue<string>())];

    private static string NewUrl(string scope = "user") => $"{(scope == "server" ? "http" : "https")}://hook-{Guid.NewGuid():N}.example.test/hook";

    private async Task<string> MemberAsync(string name) => await TestUsers.ApprovedAsync($"{name}-{Guid.NewGuid():N}@example.test");

    private static async Task<(string Id, string Secret, string Url)> CreateWebhookAsync(
        HttpClient client, string[] events, bool includeText = false, string scope = "user", string name = "Journey hook")
    {
        var url = NewUrl(scope);
        var response = await client.PostAsJsonAsync("/api/webhooks", new { name, url, scope, events, includeText, active = true });
        response.StatusCode.ShouldBe(HttpStatusCode.Created);
        var body = (await JsonOf(response))!;
        return (body["id"]!.GetValue<string>(), body["secret"]!.GetValue<string>(), url);
    }

    private static async Task<Guid> UploadAsync(HttpClient client, bool sendToWebhooks = true)
        => await CreateAsync(client, NewRequest($"journey-{Guid.NewGuid():N}") with { SendToWebhooks = sendToWebhooks });

    private List<ReceivedRequest> Sent(string url) => [.. Receiver.Requests.Where(r => r.Url == url)];

    private async Task WaitForAsync(string url, int count)
        => await Kit.EventuallyAsync(() => Task.FromResult(Sent(url).Count >= count), $"{count} request(s) to {url}");

    private static JsonNode BodyOf(ReceivedRequest request) => JsonNode.Parse(request.Body)!;

    private static string SignatureFor(string secret, ReceivedRequest request)
    {
        var key = Convert.FromBase64String(secret["whsec_".Length..]);
        var signed = $"{request.Headers["webhook-id"]}.{request.Headers["webhook-timestamp"]}.{request.Body}";
        return "v1," + Convert.ToBase64String(HMACSHA256.HashData(key, Encoding.UTF8.GetBytes(signed)));
    }

    private static string PathOf(string absoluteUrl)
    {
        absoluteUrl.ShouldStartWith(PUBLIC_URL);
        return new Uri(absoluteUrl).PathAndQuery;
    }

    private static async Task<JsonNode> LogAsync(HttpClient client, string webhookId, string filter = "all")
        => (await JsonOf(await client.GetAsync($"/api/webhooks/{webhookId}/deliveries?filter={filter}")))!;

    private static async Task<JsonNode> DetailAsync(HttpClient client, string webhookId, string deliveryId)
        => (await JsonOf(await client.GetAsync($"/api/webhooks/{webhookId}/deliveries/{deliveryId}")))!;

    // Moves the fake clock by one step per poll until the condition holds: the pump only looks when the clock moves.
    private async Task AdvanceUntilAsync(TimeSpan step, Func<Task<bool>> done, string what)
        => await Kit.EventuallyAsync(async () =>
        {
            if (await done())
            {
                return true;
            }
            Clock.Advance(step);
            return await done();
        }, what);

    private async Task<DeliveryStatus> StatusOfAsync(string webhookId, string deliveryId)
        => (await Kit.DeliveriesAsync(webhookId)).Single(d => d.Id == deliveryId).Status;

    [Test]
    public async Task Upload_WhenAWebhookListens_ShouldDeliverASignedTranscriptReady()
    {
        var client = ClientFor(await MemberAsync("signed"));
        var (id, secret, url) = await CreateWebhookAsync(client, TRANSCRIPT_READY);

        var recordingId = await UploadAsync(client);

        await WaitForAsync(url, 1);
        var request = Sent(url).Single();
        request.Method.ShouldBe("POST");
        request.Headers["content-type"].ShouldStartWith("application/json");
        request.Headers["scribeworks-event"].ShouldBe("transcript.ready");
        request.Headers["webhook-signature"].ShouldBe(SignatureFor(secret, request));
        long.Parse(request.Headers["webhook-timestamp"]).ShouldBe(Clock.GetUtcNow().ToUnixTimeSeconds());
        var body = BodyOf(request);
        body["type"]!.GetValue<string>().ShouldBe("transcript.ready");
        body["webhook"]!["id"]!.GetValue<string>().ShouldBe(id);
        body["recording"]!["id"]!.GetValue<string>().ShouldBe(recordingId.ToString());
        body["transcript"]!["fetch_url"]!.GetValue<string>().ShouldStartWith(PUBLIC_URL + "/api/hooks/fetch/");
        request.Headers["webhook-id"].ShouldStartWith("msg_");
        // The receiver sees the request before the outcome is written, so the log is read once its row says Delivered.
        var row = await WaitForRowAsync(client, id, "Delivered");
        (await LogAsync(client, id))["rows"]!.AsArray().Count.ShouldBe(1);
        row["status"]!["kind"]!.GetValue<string>().ShouldBe("delivered");
    }

    [Test]
    public async Task Upload_WhenAWebhookListens_ShouldDeliverTranscriptReadyAndUploadedOnCreate()
    {
        var client = ClientFor(await MemberAsync("uploaded"));
        var (id, _, url) = await CreateWebhookAsync(client, ["recording.uploaded", "transcript.ready"]);

        var recordingId = await UploadAsync(client);

        await WaitForAsync(url, 2);
        var uploaded = Sent(url).Select(BodyOf).Single(b => b["type"]!.GetValue<string>() == "recording.uploaded");
        Sent(url).Select(BodyOf).ShouldContain(b => b["type"]!.GetValue<string>() == "transcript.ready");
        var audio = uploaded["audio"]!;
        audio["content_type"].ShouldBeNull();
        audio["bytes"].ShouldBeNull();
        var link = PathOf(audio["fetch_url"]!.GetValue<string>());
        (await AnonymousClient.GetAsync(link)).StatusCode.ShouldBe(HttpStatusCode.NotFound);

        (await PutAudioAsync(client, recordingId, [1, 2, 3, 4, 5], "audio/ogg")).EnsureSuccessStatusCode();

        var fetched = await AnonymousClient.GetAsync(link);
        fetched.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await fetched.Content.ReadAsByteArrayAsync()).ShouldBe([1, 2, 3, 4, 5]);
        // Events leave the queue in order, so the next recording's two events arriving shows the PUT raised none of its own.
        await UploadAsync(client);
        await WaitForAsync(url, 4);
        Sent(url).Count.ShouldBe(4);
        await Kit.EventuallyAsync(async () => (await Kit.DeliveriesAsync(id)).Count >= 4, "the second upload's deliveries to be logged");
        (await Kit.DeliveriesAsync(id)).Count.ShouldBe(4);
        (await Kit.DeliveriesAsync(id)).Count(d => d.RecordingId == recordingId).ShouldBe(2);
    }

    [Test]
    public async Task Delivery_WhenFetchLinkIsFollowed_ShouldReturnTheTranscript()
    {
        var client = ClientFor(await MemberAsync("fetch"));
        var (_, _, url) = await CreateWebhookAsync(client, TRANSCRIPT_READY);
        var recordingId = await UploadAsync(client);
        await WaitForAsync(url, 1);
        var link = PathOf(BodyOf(Sent(url).Single())["transcript"]!["fetch_url"]!.GetValue<string>());

        var response = await AnonymousClient.GetAsync(link);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = (await JsonOf(response))!;
        ContractShape.AssertMatches(body, "webhooks/fetch-transcript.json");
        body["id"]!.GetValue<string>().ShouldNotBeNullOrEmpty();
        body["text"]!.GetValue<string>().ShouldBe("Okay, let's start with the roadmap.\nFirst item is the mobile release.\nThanks everyone.");
        body["segments"]!.AsArray().Count.ShouldBe(3);
        (await client.DeleteAsync($"/api/recordings/{recordingId}")).EnsureSuccessStatusCode();
        (await AnonymousClient.GetAsync(link)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Delivery_WhenIncludeTextIsOn_ShouldCarryTheText()
    {
        var client = ClientFor(await MemberAsync("text"));
        var (_, _, url) = await CreateWebhookAsync(client, TRANSCRIPT_READY, includeText: true);

        await UploadAsync(client);

        await WaitForAsync(url, 1);
        var transcript = BodyOf(Sent(url).Single())["transcript"]!;
        transcript["format"]!.GetValue<string>().ShouldBe("text");
        transcript["text"]!.GetValue<string>().ShouldBe("Okay, let's start with the roadmap.\nFirst item is the mobile release.\nThanks everyone.");
        transcript["fetch_url"].ShouldBeNull();
        transcript["fetch_expires_at"].ShouldBeNull();
    }

    [Test]
    public async Task Upload_WhenRecordingIsOptedOut_ShouldLogSkippedForPersonalAndServerWebhooks()
    {
        var member = ClientFor(await MemberAsync("optout"));
        var personal = await CreateWebhookAsync(member, TRANSCRIPT_READY, name: "Mine");
        var server = await CreateWebhookAsync(Client, TRANSCRIPT_READY, scope: "server", name: "Everyone");
        var control = await CreateWebhookAsync(member, TRANSCRIPT_READY, name: "Control");

        await UploadAsync(member, sendToWebhooks: false);
        await UploadAsync(member);

        // The control hook's delivery of the second upload comes after the first upload's events were handled.
        await WaitForAsync(control.Url, 1);
        await Kit.EventuallyAsync(async () => (await Kit.DeliveriesAsync(server.Id)).Count == 2, "both uploads to reach the server webhook's log");
        Sent(personal.Url).Count.ShouldBe(1);
        foreach (var (id, who, owner) in new[] { (personal.Id, "personal", member), (server.Id, "server", Client) })
        {
            var skipped = (await LogAsync(owner, id, "skipped"))["rows"]!.AsArray();
            skipped.Count.ShouldBe(1, who);
            skipped[0]!["status"]!["label"]!.GetValue<string>().ShouldBe("Skipped · opted out", who);
        }
        Sent(server.Url).Count.ShouldBe(1);
    }

    [Test]
    public async Task Delete_WhenAWebhookListens_ShouldDeliverDeletedWithNoContent()
    {
        var client = ClientFor(await MemberAsync("deleted"));
        var (_, _, url) = await CreateWebhookAsync(client, ["recording.deleted"]);
        var recordingId = await UploadAsync(client);

        (await client.DeleteAsync($"/api/recordings/{recordingId}")).EnsureSuccessStatusCode();

        await WaitForAsync(url, 1);
        var request = Sent(url).Single();
        request.Headers["scribeworks-event"].ShouldBe("recording.deleted");
        var body = BodyOf(request);
        body["type"]!.GetValue<string>().ShouldBe("recording.deleted");
        body["recording"]!["id"]!.GetValue<string>().ShouldBe(recordingId.ToString());
        body["deleted_by"]!["name"].ShouldNotBeNull();
        body["transcript"].ShouldBeNull();
        body["audio"].ShouldBeNull();
        request.Body.ShouldNotContain("fetch_url");
        request.Body.ShouldNotContain("roadmap");
    }

    [Test]
    public async Task Delivery_WhenReceiverFailsThenRecovers_ShouldRetryAfterOneMinuteAndDeliver()
    {
        var client = ClientFor(await MemberAsync("retry"));
        var (id, _, url) = await CreateWebhookAsync(client, TRANSCRIPT_READY);
        Receiver.Reply(url, HttpStatusCode.BadGateway, "bad gateway");

        await UploadAsync(client);

        await WaitForAsync(url, 1);
        var row = await WaitForRowAsync(client, id, "Retrying");
        row["status"]!["label"]!.GetValue<string>().ShouldStartWith("Retrying at ");
        var failedAt = Clock.GetUtcNow();
        (await Kit.WebhookAsync(id)).FailingSince.ShouldNotBeNull();
        Sent(url).Count.ShouldBe(1);

        await AdvanceUntilAsync(TimeSpan.FromSeconds(15), () => Task.FromResult(Sent(url).Count >= 2), "the retry to arrive");

        (Clock.GetUtcNow() - failedAt).ShouldBeGreaterThanOrEqualTo(TimeSpan.FromMinutes(1));
        var deliveryId = row["id"]!.GetValue<string>();
        Sent(url)[1].Headers["webhook-id"].ShouldBe(Sent(url)[0].Headers["webhook-id"]);
        await Kit.EventuallyAsync(async () => await StatusOfAsync(id, deliveryId) == DeliveryStatus.Delivered, "the delivery to be marked delivered");
        var detail = await DetailAsync(client, id, deliveryId);
        detail["tries"]!.AsArray().Count.ShouldBe(2);
        detail["triesLabel"]!.GetValue<string>().ShouldBe("2 of 4");
        var webhook = await Kit.WebhookAsync(id);
        webhook.FailingSince.ShouldBeNull();
        webhook.ConsecutiveFailures.ShouldBe(0);
    }

    // Fails every try of every delivery of a webhook: the first try at once, then the three retries after 1 minute, 1 hour, 6 hours.
    private void FailAllTries(string url, int deliveries)
    {
        for (var i = 0; i < deliveries * 4; i++)
        {
            Receiver.Reply(url, HttpStatusCode.InternalServerError, "nope");
        }
    }

    private async Task RunRetriesAsync(string url, int deliveries)
    {
        await WaitForAsync(url, deliveries);
        TimeSpan[] steps = [TimeSpan.FromMinutes(1), TimeSpan.FromHours(1), TimeSpan.FromHours(6)];
        for (var stage = 0; stage < steps.Length; stage++)
        {
            var expected = deliveries * (stage + 2);
            await AdvanceUntilAsync(steps[stage], () => Task.FromResult(Sent(url).Count >= expected), $"stage {stage + 1} retries to arrive");
        }
    }

    private static async Task<JsonArray> NoticesAsync(HttpClient client)
        => (await JsonOf(await client.GetAsync("/api/webhooks/notices")))!["notices"]!.AsArray();

    [Test]
    public async Task Webhook_WhenTenDeliveriesFail_ShouldTurnOffNotifyAndStopSending()
    {
        var email = await MemberAsync("tenfail");
        var client = ClientFor(email);
        var (id, _, url) = await CreateWebhookAsync(client, TRANSCRIPT_READY, name: "Flaky hook");
        var control = await CreateWebhookAsync(client, TRANSCRIPT_READY, name: "Control");
        FailAllTries(url, 10);

        for (var i = 0; i < 10; i++)
        {
            await UploadAsync(client);
        }
        await RunRetriesAsync(url, 10);

        await Kit.EventuallyAsync(async () => (await Kit.WebhookAsync(id)).TurnedOffAt != null, "the webhook to be turned off");
        var webhook = await Kit.WebhookAsync(id);
        webhook.ConsecutiveFailures.ShouldBe(10);
        (await LogAsync(client, id, "failed"))["rows"]!.AsArray().Count.ShouldBe(10);
        var list = (await JsonOf(await client.GetAsync("/api/webhooks")))!;
        list["rows"]!.AsArray().Single(r => r!["id"]!.GetValue<string>() == id)!["status"]!["label"]!.GetValue<string>().ShouldBe("Turned off");
        // The notice is saved just after the webhook is turned off, so it can still be on its way here.
        await Kit.EventuallyAsync(async () => (await NoticesAsync(client)).Count > 0, "the notice to be saved");
        var notices = await NoticesAsync(client);
        notices.Count.ShouldBe(1);
        notices[0]!["title"]!.GetValue<string>().ShouldContain("Flaky hook");
        notices[0]!["logUrl"]!.GetValue<string>().ShouldContain(id);

        var sentBefore = Sent(url).Count;
        await UploadAsync(client);
        await WaitForAsync(control.Url, 11);
        Sent(url).Count.ShouldBe(sentBefore);

        (await client.PostAsync($"/api/webhooks/{id}/turn-on", null)).StatusCode.ShouldBe(HttpStatusCode.NoContent);
        (await Kit.WebhookAsync(id)).TurnedOffAt.ShouldBeNull();
        (await JsonOf(await client.GetAsync("/api/webhooks/notices")))!["notices"]!.AsArray().ShouldBeEmpty();
        await UploadAsync(client);
        await WaitForAsync(url, sentBefore + 1);
    }

    [Test]
    public async Task Secret_WhenRotatedKeepingOld_ShouldSendTwoSignaturesThenOneAfter24Hours()
    {
        var client = ClientFor(await MemberAsync("rotate"));
        var (id, oldSecret, url) = await CreateWebhookAsync(client, TRANSCRIPT_READY);
        var rotated = (await JsonOf(await client.PostAsJsonAsync($"/api/webhooks/{id}/secret", new { keepOld = true })))!;
        var newSecret = rotated["secret"]!.GetValue<string>();

        await UploadAsync(client);

        await WaitForAsync(url, 1);
        var both = Sent(url)[0].Headers["webhook-signature"].Split(' ');
        both.ShouldBe([SignatureFor(newSecret, Sent(url)[0]), SignatureFor(oldSecret, Sent(url)[0])]);

        Clock.Advance(TimeSpan.FromHours(24) + TimeSpan.FromMinutes(1));
        await UploadAsync(client);

        await WaitForAsync(url, 2);
        Sent(url)[1].Headers["webhook-signature"].ShouldBe(SignatureFor(newSecret, Sent(url)[1]));
    }

    [Test]
    public async Task Redeliver_WhenFailed_ShouldReuseTheWebhookIdHeaderWithANewTimestampAndShowANewTry()
    {
        var client = ClientFor(await MemberAsync("redeliver"));
        var (id, _, url) = await CreateWebhookAsync(client, TRANSCRIPT_READY);
        FailAllTries(url, 1);
        await UploadAsync(client);
        await RunRetriesAsync(url, 1);
        var row = await WaitForRowAsync(client, id, "Failed");
        var deliveryId = row["id"]!.GetValue<string>();
        row["canRedeliver"]!.GetValue<bool>().ShouldBeTrue();
        var before = Sent(url).Count;
        Clock.Advance(TimeSpan.FromMinutes(5));

        var response = await client.PostAsync($"/api/webhooks/{id}/deliveries/{deliveryId}/redeliver", null);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var sent = Sent(url);
        sent.Count.ShouldBe(before + 1);
        sent[^1].Headers["webhook-id"].ShouldBe(sent[0].Headers["webhook-id"]);
        sent[^1].Headers["webhook-timestamp"].ShouldNotBe(sent[0].Headers["webhook-timestamp"]);
        var detail = (await JsonOf(response))!;
        detail["tries"]!.AsArray().Count.ShouldBe(5);
        detail["status"]!["label"]!.GetValue<string>().ShouldBe("Delivered");
        (await Kit.WebhookAsync(id)).ConsecutiveFailures.ShouldBe(0);
    }

    [Test]
    public async Task Delivery_WhenRecordingIsOptedOutBeforeARetry_ShouldBecomeSkipped()
    {
        var client = ClientFor(await MemberAsync("optout-retry"));
        var (id, _, url) = await CreateWebhookAsync(client, TRANSCRIPT_READY);
        Receiver.Reply(url, HttpStatusCode.BadGateway);
        var recordingId = await UploadAsync(client);
        await WaitForAsync(url, 1);
        await WaitForRowAsync(client, id, "Retrying");

        (await client.PutAsJsonAsync($"/api/recordings/{recordingId}/webhooks", new { send = false })).EnsureSuccessStatusCode();
        await AdvanceUntilAsync(TimeSpan.FromMinutes(1), async () => (await LogAsync(client, id, "skipped"))["rows"]!.AsArray().Count == 1,
            "the retry to become skipped");

        Sent(url).Count.ShouldBe(1);
        (await LogAsync(client, id))["rows"]![0]!["status"]!["label"]!.GetValue<string>().ShouldBe("Skipped · opted out");
    }

    [Test]
    public async Task TestEvent_WhenSent_ShouldArriveWithTestTrueAndAppearInTheLogAsWebhookTest()
    {
        var client = ClientFor(await MemberAsync("test-event"));
        var (id, secret, url) = await CreateWebhookAsync(client, TRANSCRIPT_READY);

        var response = await client.PostAsJsonAsync($"/api/webhooks/{id}/test", new { @event = "transcript.ready" });

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        (await JsonOf(response))!["delivered"]!.GetValue<bool>().ShouldBeTrue();
        var request = Sent(url).Single();
        request.Headers["scribeworks-event"].ShouldBe("transcript.ready");
        request.Headers["webhook-signature"].ShouldBe(SignatureFor(secret, request));
        var body = BodyOf(request);
        body["test"]!.GetValue<bool>().ShouldBeTrue();
        body["type"]!.GetValue<string>().ShouldBe("transcript.ready");
        var rows = (await LogAsync(client, id))["rows"]!.AsArray();
        rows.Count.ShouldBe(1);
        rows[0]!["event"]!.GetValue<string>().ShouldBe("webhook.test");
        rows[0]!["status"]!["label"]!.GetValue<string>().ShouldBe("Test · delivered");
        (await Kit.WebhookAsync(id)).FailingSince.ShouldBeNull();
    }

    [Test]
    public async Task ServerWebhook_WhenAMemberUploads_ShouldGetItAndTheMemberSeesItsNameAndHost()
    {
        var member = ClientFor(await MemberAsync("member"));
        var (id, _, url) = await CreateWebhookAsync(Client, TRANSCRIPT_READY, scope: "server", name: "Team archive");

        await UploadAsync(member);

        await WaitForAsync(url, 1);
        BodyOf(Sent(url).Single())["webhook"]!["scope"]!.GetValue<string>().ShouldBe("server");
        var page = (await JsonOf(await member.GetAsync("/api/webhooks")))!;
        var note = page["serverWebhooks"]!.AsArray().Single(n => n!["name"]!.GetValue<string>() == "Team archive")!;
        note["host"]!.GetValue<string>().ShouldBe(new Uri(url).Host);
        (await member.GetAsync($"/api/webhooks/{id}")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Log_WhenThirtyDaysPass_ShouldBeEmptied()
    {
        var client = ClientFor(await MemberAsync("sweep"));
        var (id, _, url) = await CreateWebhookAsync(client, TRANSCRIPT_READY);
        await UploadAsync(client);
        await WaitForAsync(url, 1);
        await WaitForRowAsync(client, id, "Delivered");

        Clock.Advance(RetentionSweep.KEEP_FOR + TimeSpan.FromMinutes(1));
        await AdvanceUntilAsync(RetentionSweep.PERIOD, async () => (await LogAsync(client, id))["rows"]!.AsArray().Count == 0, "the log to be emptied");

        (await LogAsync(client, id))["counts"]!["all"]!.GetValue<int>().ShouldBe(0);
        (await client.GetAsync($"/api/webhooks/{id}")).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Delivery_WhenAnotherServerStartsOnTheSameDatabase_ShouldResumeWaitingDeliveriesAndNotMarkFailed()
    {
        var email = await MemberAsync("restart");
        var client = ClientFor(email);
        var recordingId = await UploadAsync(client);
        var (id, _, url) = await CreateWebhookAsync(client, TRANSCRIPT_READY);
        var now = Clock.GetUtcNow();
        const string body = "{\"type\":\"transcript.ready\"}";
        var retrying = await Kit.SeedDeliveryAsync(id, d =>
        {
            d.RecordingId = recordingId;
            d.Status = DeliveryStatus.Retrying;
            d.Tries = 1;
            d.NextTryAt = now.AddHours(1);
            d.Body = body;
        });
        var sending = await Kit.SeedDeliveryAsync(id, d =>
        {
            d.RecordingId = recordingId;
            d.Status = DeliveryStatus.Sending;
            d.Tries = 0;
            d.Body = body;
        });

        // A second host on the same database is a server starting up with rows waiting. This host is left running, but its schedule never held them.
        // The new host also picks up rows other tests left waiting in the shared database, so only this webhook's requests are read.
        var receiver = new WebhookReceiver();
        List<ReceivedRequest> Mine() => [.. receiver.Requests.Where(r => r.Url == url)];
        var hosts = new FakeHostAddresses();
        using var restarted = TestAppFactory.Create(DbPath, ADMIN_EMAIL, Clock, ExtraConfig,
            new Dictionary<string, HttpMessageHandler>
            {
                [WebhookHttp.PERSONAL_CLIENT] = receiver,
                [WebhookHttp.SERVER_CLIENT] = receiver,
            },
            services => services.Swap<IHostAddresses>(hosts).WithoutWebhookOutlet());
        using var restartedClient = ClientFor(restarted, email);
        (await restartedClient.GetAsync("/api/me")).EnsureSuccessStatusCode();

        await AdvanceUntilAsync(RetryPump.INTERVAL, () => Task.FromResult(Mine().Count >= 1), "the delivery left sending to go out");
        Mine().Single().Headers["webhook-id"].ShouldBe(sending);
        await AdvanceUntilAsync(TimeSpan.FromHours(1), () => Task.FromResult(Mine().Count >= 2), "the waiting retry to go out");

        Mine().Select(r => r.Headers["webhook-id"]).ShouldBe([sending, retrying], ignoreOrder: true);
        await Kit.EventuallyAsync(async () => (await Kit.DeliveriesAsync(id)).All(d => d.Status == DeliveryStatus.Delivered), "both to be delivered");
        (await Kit.WebhookAsync(id)).ConsecutiveFailures.ShouldBe(0);
    }

    private async Task<JsonNode> WaitForRowAsync(HttpClient client, string webhookId, string statusWord)
    {
        JsonNode? found = null;
        await Kit.EventuallyAsync(async () =>
        {
            found = (await LogAsync(client, webhookId))["rows"]!.AsArray()
                .FirstOrDefault(r => r!["status"]!["label"]!.GetValue<string>().StartsWith(statusWord, StringComparison.Ordinal));
            return found != null;
        }, $"a {statusWord} delivery in the log");
        return found!;
    }

    [Test]
    public async Task SummaryAndCleanup_WhenTheyFinish_ShouldDeliverOneSignedEventEach()
    {
        var client = ClientFor(await MemberAsync("later-jobs"));
        var (id, secret, url) = await CreateWebhookAsync(client, ["summary.ready", "cleanup.ready"]);

        var recordingId = await UploadWithJobsAsync(client);

        await WaitForAsync(url, 2);
        await Factory.Services.GetRequiredService<SummaryWork>().WhenIdleAsync();
        await Factory.Services.GetRequiredService<CleanupWork>().WhenIdleAsync();
        TypesSent(url).Order().ToList().ShouldBe(["cleanup.ready", "summary.ready"]);
        foreach (var request in Sent(url))
        {
            request.Headers["webhook-signature"].ShouldBe(SignatureFor(secret, request));
            request.Headers["scribeworks-event"].ShouldBe(BodyOf(request)["type"]!.GetValue<string>());
            BodyOf(request)["webhook"]!["id"]!.GetValue<string>().ShouldBe(id);
            BodyOf(request)["recording"]!["id"]!.GetValue<string>().ShouldBe(recordingId.ToString());
        }
        BodyOf(Sent(url).Single(r => r.Headers["scribeworks-event"] == "cleanup.ready"))["cleanup"]!["state"]!.GetValue<string>().ShouldBe("ready");
        BodyOf(Sent(url).Single(r => r.Headers["scribeworks-event"] == "summary.ready")).AsObject().ContainsKey("summary").ShouldBeTrue();
    }

    [Test]
    public async Task Summary_WhenOneFailsAndTheNextSucceeds_ShouldDeliverSummaryReadyOnlyForTheSuccess()
    {
        var client = ClientFor(await MemberAsync("failed-summary"));
        var (_, _, url) = await CreateWebhookAsync(client, ["summary.ready"]);
        _summaries.Hold();
        var failing = await UploadWithJobsAsync(client);
        (await _summaries.NextStartedAsync()).ShouldBe(failing);
        _summaries.FailOn(failing);
        _summaries.Release();
        await Factory.Services.GetRequiredService<SummaryWork>().WhenIdleAsync();

        var succeeding = await UploadWithJobsAsync(client);

        await WaitForAsync(url, 1);
        await Factory.Services.GetRequiredService<SummaryWork>().WhenIdleAsync();
        Sent(url).Count.ShouldBe(1);
        BodyOf(Sent(url).Single())["recording"]!["id"]!.GetValue<string>().ShouldBe(succeeding.ToString());
    }

    [Test]
    public async Task Speakers_WhenRenamedOnTheWeb_ShouldDeliverSpeakersNamedWithTheNewLabel()
    {
        var client = ClientFor(await MemberAsync("named"));
        var (id, secret, url) = await CreateWebhookAsync(client, ["speakers.named"]);
        var recordingId = await UploadAsync(client);
        var speakerId = await SeedSpeakerAsync(recordingId);

        var response = await client.PatchAsJsonAsync($"/api/recordings/{recordingId}/speakers/{speakerId}", new { name = "Lena Fischer" });

        response.EnsureSuccessStatusCode();
        await WaitForAsync(url, 1);
        var request = Sent(url).Single();
        request.Headers["webhook-signature"].ShouldBe(SignatureFor(secret, request));
        request.Headers["scribeworks-event"].ShouldBe("speakers.named");
        var body = BodyOf(request);
        body["webhook"]!["id"]!.GetValue<string>().ShouldBe(id);
        body["recording"]!["id"]!.GetValue<string>().ShouldBe(recordingId.ToString());
        body["speaker"]!["id"]!.GetValue<string>().ShouldBe(speakerId.ToString());
        body["speaker"]!["name"]!.GetValue<string>().ShouldBe("Lena Fischer");
        body["named_by"]!["name"].ShouldNotBeNull();
    }

    private async Task<Guid> SeedSpeakerAsync(Guid recordingId)
    {
        using var scope = Factory.Services.CreateScope();
        var db = scope.ServiceProvider.GetRequiredService<AppDbContext>();
        var speaker = new Speaker { Id = Guid.NewGuid(), RecordingId = recordingId, Number = 1, CreatedAt = Clock.GetUtcNow() };
        db.Speakers.Add(speaker);
        (await db.Recordings.SingleAsync(r => r.Id == recordingId)).SpeakersState = SpeakersState.Done;
        await db.SaveChangesAsync();
        return speaker.Id;
    }
}
