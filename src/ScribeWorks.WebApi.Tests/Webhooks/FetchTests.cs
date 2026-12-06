using System.Net;
using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Tests.Contracts;

namespace ScribeWorks.WebApi.Tests.Webhooks;

[TestFixture]
public class FetchTests : WebhooksFixture
{
    private const string PUBLIC_URL = "https://scribe.example.test";

    private static readonly TimeSpan Day = TimeSpan.FromHours(24);

    protected override Dictionary<string, string?> ExtraConfig
        => new(base.ExtraConfig) { ["SCRIBEWORKS_PUBLIC_URL"] = PUBLIC_URL };

    [Test]
    public async Task Fetch_WhenTokenIsFresh_ShouldReturnTheTranscript()
    {
        var id = await CreateAsync(Client, NewRequest("fetch-fresh"));
        var path = await LinkAsync(id, "transcript");

        var response = await AnonymousClient.GetAsync(path);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        var body = (await JsonOf(response))!;
        ContractShape.AssertMatches(body, "webhooks/fetch-transcript.json");
        body["id"]!.GetValue<string>().ShouldBe(id.ToString());
        body["format"]!.GetValue<string>().ShouldBe("text");
        body["language"]!.GetValue<string>().ShouldBe("en");
        body["text"]!.GetValue<string>().ShouldBe("Okay, let's start with the roadmap.\nFirst item is the mobile release.\nThanks everyone.");
        body["segments"]!.AsArray().Count.ShouldBe(3);
        body["segments"]![1]!["start_ms"]!.GetValue<long>().ShouldBe(4200);
        body["segments"]![1]!["end_ms"]!.GetValue<long>().ShouldBe(9800);
    }

    [Test]
    public async Task Fetch_WhenAudio_ShouldStreamIt()
    {
        var id = await CreateAsync(Client, NewRequest("fetch-audio"));
        (await PutAudioAsync(Client, id, [9, 8, 7, 6], "audio/ogg")).EnsureSuccessStatusCode();
        var path = await LinkAsync(id, "audio");

        var response = await AnonymousClient.GetAsync(path);

        response.StatusCode.ShouldBe(HttpStatusCode.OK);
        response.Content.Headers.ContentType!.MediaType.ShouldBe("audio/ogg");
        (await response.Content.ReadAsByteArrayAsync()).ShouldBe([9, 8, 7, 6]);
    }

    [Test]
    public async Task FetchAudio_WhenBlobFileIsMissing_ShouldReturn404()
    {
        var id = await CreateAsync(Client, NewRequest("fetch-missing-blob"));
        (await PutAudioAsync(Client, id, [4, 5, 6])).EnsureSuccessStatusCode();
        File.Delete(Path.Combine(BlobPath, id.ToString("N")));
        var path = await LinkAsync(id, "audio");

        var response = await AnonymousClient.GetAsync(path);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Fetch_WhenAudioNotYetUploaded_ShouldBe404()
    {
        var id = await CreateAsync(Client, NewRequest("fetch-no-audio"));
        var path = await LinkAsync(id, "audio");

        var response = await AnonymousClient.GetAsync(path);

        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await GetAsync(await LinkAsync(id, "transcript"))).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Fetch_WhenOneSecondBefore24Hours_ShouldWork()
    {
        var id = await CreateAsync(Client, NewRequest("fetch-edge"));
        var path = await LinkAsync(id, "transcript");

        Clock.Advance(Day - TimeSpan.FromSeconds(1));

        (await AnonymousClient.GetAsync(path)).StatusCode.ShouldBe(HttpStatusCode.OK);
    }

    [Test]
    public async Task Fetch_WhenOlderThan24Hours_ShouldBe404()
    {
        var id = await CreateAsync(Client, NewRequest("fetch-old"));
        var path = await LinkAsync(id, "transcript");

        Clock.Advance(Day + TimeSpan.FromSeconds(1));

        var response = await AnonymousClient.GetAsync(path);
        response.StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await JsonOf(response))!["error"].ShouldNotBeNull();
    }

    [Test]
    public async Task Fetch_WhenTampered_ShouldBe404()
    {
        var id = await CreateAsync(Client, NewRequest("fetch-tampered"));
        var path = await LinkAsync(id, "transcript");
        var tampered = path[..^1] + (path[^1] == 'A' ? 'B' : 'A');

        (await AnonymousClient.GetAsync(tampered)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await AnonymousClient.GetAsync("/api/hooks/fetch/not-a-token")).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    [Test]
    public async Task Fetch_WhenRecordingIsDeletedOrOptedOut_ShouldBe404()
    {
        var deleted = await CreateAsync(Client, NewRequest("fetch-deleted"));
        var optedOut = await CreateAsync(Client, NewRequest("fetch-opted-out"));
        var deletedPath = await LinkAsync(deleted, "transcript");
        var optedOutPath = await LinkAsync(optedOut, "transcript");
        (await AnonymousClient.GetAsync(optedOutPath)).StatusCode.ShouldBe(HttpStatusCode.OK);

        (await Client.DeleteAsync($"/api/recordings/{deleted}")).EnsureSuccessStatusCode();
        await Kit.SetSendToWebhooksAsync(optedOut, false);

        (await AnonymousClient.GetAsync(deletedPath)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
        (await AnonymousClient.GetAsync(optedOutPath)).StatusCode.ShouldBe(HttpStatusCode.NotFound);
    }

    // The path of the link a receiver would be given for this recording, built the way an event body builds it.
    private async Task<string> LinkAsync(Guid recordingId, string kind)
    {
        var webhook = await Kit.WebhookAsync(await Kit.SeedWebhookAsync(ADMIN_EMAIL));
        var e = new RecordingEvent(EventIds.New(Clock.GetUtcNow()), EventTypes.RECORDING_UPLOADED, Clock.GetUtcNow(), recordingId, webhook.OwnerId, null, new Dictionary<string, string>());
        using var scope = Factory.Services.CreateScope();
        var json = await scope.ServiceProvider.GetRequiredService<IPayloadBuilder>().BuildAsync(e, webhook);
        var block = JsonNode.Parse(json)![kind == "audio" ? "audio" : "transcript"]!;
        var url = block["fetch_url"]!.GetValue<string>();
        url.ShouldStartWith(PUBLIC_URL);
        return url[PUBLIC_URL.Length..];
    }

    private Task<HttpResponseMessage> GetAsync(string path) => AnonymousClient.GetAsync(path);
}
