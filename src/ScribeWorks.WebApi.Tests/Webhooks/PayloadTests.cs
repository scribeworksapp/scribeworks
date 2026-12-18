using System.Text.Json.Nodes;
using Microsoft.Extensions.DependencyInjection;
using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Webhooks.Data;
using ScribeWorks.WebApi.Features.Webhooks.Delivery;
using ScribeWorks.WebApi.Tests.Contracts;
using ScribeWorks.WebApi.Tests.Tags;

namespace ScribeWorks.WebApi.Tests.Webhooks;

[TestFixture]
public class PayloadTests : WebhooksFixture
{
    private const string PUBLIC_URL = "https://scribe.example.test";

    private const string FETCH_PREFIX = PUBLIC_URL + "/api/hooks/fetch/";

    protected override Dictionary<string, string?> ExtraConfig
        => new(base.ExtraConfig) { ["SCRIBEWORKS_PUBLIC_URL"] = PUBLIC_URL + "/" };

    [Test]
    public async Task Build_WhenTranscriptReady_ShouldMatchGolden()
    {
        var (webhook, recordingId) = await SeededAsync("payload-ready");

        var body = await BuildAsync(EventTypes.TRANSCRIPT_READY, recordingId, webhook);

        ContractShape.AssertMatches(body, "webhooks/events/transcript.ready.json");
        body["type"]!.GetValue<string>().ShouldBe("transcript.ready");
        body["webhook"]!["id"]!.GetValue<string>().ShouldBe(webhook.Id);
        body["webhook"]!["scope"]!.GetValue<string>().ShouldBe("user");
        body["recording"]!["id"]!.GetValue<string>().ShouldBe(recordingId.ToString());
        body["recording"]!["title"]!.GetValue<string>().ShouldBe("Plaud · 5 Dec 07:15");
        body["recording"]!["recorded_at"]!.GetValue<string>().ShouldBe("2026-12-05T00:15:00Z");
        body["recording"]!["duration_s"]!.GetValue<int>().ShouldBe(3723);
        body["recording"]!["source"]!.GetValue<string>().ShouldBe("Plaud");
        body["recording"]!["url"]!.GetValue<string>().ShouldBe($"{PUBLIC_URL}/recordings/{recordingId}");
        body["transcript"]!["fetch_url"]!.GetValue<string>().ShouldStartWith(FETCH_PREFIX);
        body["transcript"]!["fetch_expires_at"]!.GetValue<string>().ShouldBe("2026-01-03T03:04:05Z");
        body["audio"].ShouldBeNull();
    }

    [Test]
    public async Task Build_WhenIncludeText_ShouldCarryTextAndNoLink()
    {
        var (webhook, recordingId) = await SeededAsync("payload-text", includeText: true);

        var body = await BuildAsync(EventTypes.TRANSCRIPT_READY, recordingId, webhook);

        ContractShape.AssertMatches(body, "webhooks/events/transcript.ready.text.json");
        var transcript = body["transcript"]!.AsObject();
        transcript["format"]!.GetValue<string>().ShouldBe("text");
        transcript["text"]!.GetValue<string>().ShouldBe("Okay, let's start with the roadmap.\nFirst item is the mobile release.\nThanks everyone.");
        transcript.ContainsKey("fetch_url").ShouldBeFalse();
        transcript.ContainsKey("fetch_expires_at").ShouldBeFalse();
    }

    [Test]
    public async Task Build_WhenUploadedWithoutAudio_ShouldLinkTheAudioWithNullSizeAndType()
    {
        // The audio link goes out with the recording, before any audio exists (D12, D33): it is never null.
        var (webhook, recordingId) = await SeededAsync("payload-no-audio");

        var body = await BuildAsync(EventTypes.RECORDING_UPLOADED, recordingId, webhook);

        var audio = body["audio"]!.AsObject();
        audio["content_type"].ShouldBeNull();
        audio["bytes"].ShouldBeNull();
        audio["fetch_url"]!.GetValue<string>().ShouldStartWith(FETCH_PREFIX);
        audio["fetch_expires_at"]!.GetValue<string>().ShouldBe("2026-01-03T03:04:05Z");
    }

    [Test]
    public async Task Build_WhenUploadedWithAudio_ShouldLinkIt()
    {
        var (webhook, recordingId) = await SeededAsync("payload-audio");
        (await PutAudioAsync(Client, recordingId, [1, 2, 3])).EnsureSuccessStatusCode();

        var body = await BuildAsync(EventTypes.RECORDING_UPLOADED, recordingId, webhook);

        ContractShape.AssertMatches(body, "webhooks/events/recording.uploaded.json");
        body["audio"]!["content_type"]!.GetValue<string>().ShouldBe("audio/mp4");
        body["audio"]!["bytes"]!.GetValue<long>().ShouldBe(3);
        body["audio"]!["fetch_url"]!.GetValue<string>().ShouldStartWith(FETCH_PREFIX);
    }

    [Test]
    public async Task Build_WhenUploadedWithIncludeText_ShouldKeepTheAudioLink()
    {
        var (webhook, recordingId) = await SeededAsync("payload-uploaded-text", includeText: true);
        (await PutAudioAsync(Client, recordingId, [1, 2, 3])).EnsureSuccessStatusCode();

        var body = await BuildAsync(EventTypes.RECORDING_UPLOADED, recordingId, webhook);

        ContractShape.AssertMatches(body, "webhooks/events/recording.uploaded.text.json");
        body["transcript"]!["text"].ShouldNotBeNull();
    }

    [Test]
    public async Task Build_WhenDeleted_ShouldCarryNoContentOrLinks()
    {
        var (webhook, recordingId) = await SeededAsync("payload-deleted");
        (await Client.DeleteAsync($"/api/recordings/{recordingId}")).EnsureSuccessStatusCode();

        var body = await BuildAsync(EventTypes.RECORDING_DELETED, recordingId, webhook, actorId: webhook.OwnerId);

        ContractShape.AssertMatches(body, "webhooks/events/recording.deleted.json");
        body["recording"]!.AsObject().Select(p => p.Key).ShouldBe(["id", "title", "owner"]);
        body["deleted_by"]!["id"]!.GetValue<string>().ShouldBe(webhook.OwnerId.ToString());
        body.ContainsKey("transcript").ShouldBeFalse();
        body.ContainsKey("audio").ShouldBeFalse();
        body.ToJsonString().ShouldNotContain("fetch");
    }

    [Test]
    public async Task Build_WhenSummaryReady_ShouldMatchGoldenAndCarryTheTemplateNameAndTags()
    {
        var (webhook, recordingId) = await SeededAsync("payload-summary");

        var body = await BuildAsync(EventTypes.SUMMARY_READY, recordingId, webhook, data: new() { ["template"] = "Meeting notes" });

        ContractShape.AssertMatches(body, "webhooks/events/summary.ready.json");
        body.Select(p => p.Key).ShouldBe(["type", "id", "occurred_at", "webhook", "recording", "summary"]);
        body["summary"]!.AsObject().Select(p => p.Key).ShouldBe(["template", "tags"]);
        body["summary"]!["tags"]!.AsArray().ShouldBeEmpty();
        body["summary"]!["template"]!.GetValue<string>().ShouldBe("Meeting notes");
    }

    [TestCase(WebhookScope.User)]
    [TestCase(WebhookScope.Server)]
    public async Task SummaryReady_ShouldCarryTheTagNames(WebhookScope scope)
    {
        // The webhook is the admin's. A server webhook sees a member's recording, and the tags on it are the member's (Q8).
        var webhook = await Kit.WebhookAsync(await Kit.SeedWebhookAsync(ADMIN_EMAIL, w => w.Scope = scope));
        var owner = scope == WebhookScope.Server ? ClientFor(await TestUsers.ApprovedAsync($"tags-{Guid.NewGuid():N}@example.test")) : Client;
        var recordingId = await CreateAsync(owner, NewRequest($"payload-tags-{scope}"));
        var roadmap = await TagKit.AddAsync(owner, $"Roadmap {scope}", "Plans");
        var hiring = await TagKit.AddAsync(owner, $"Hiring {scope}");
        var removed = await TagKit.AddAsync(owner, $"Removed {scope}");
        foreach (var tag in new[] { roadmap, hiring, removed })
        {
            await TagKit.PutOnAsync(owner, recordingId, tag);
        }

        (await owner.DeleteAsync($"/api/recordings/{recordingId}/tags/{removed}")).EnsureSuccessStatusCode();

        var body = await BuildAsync(EventTypes.SUMMARY_READY, recordingId, webhook, data: new() { ["template"] = "Meeting notes" });

        ContractShape.AssertMatches(body, "webhooks/events/summary.ready.json");
        body["summary"]!["tags"]!.AsArray().Select(t => t!.GetValue<string>()).ShouldBe([$"Hiring {scope}", $"Roadmap {scope}"]);
    }

    [Test]
    public async Task SummaryReady_WithNoTags_ShouldCarryAnEmptyList()
    {
        var (webhook, recordingId) = await SeededAsync("payload-no-tags");

        var body = await BuildAsync(EventTypes.SUMMARY_READY, recordingId, webhook);

        body["summary"]!["tags"]!.AsArray().ShouldBeEmpty();
    }

    [Test]
    public async Task OtherEvents_ShouldNotCarryTags()
    {
        var (webhook, recordingId) = await SeededAsync("payload-other-tags");
        await TagKit.PutOnAsync(Client, recordingId, await TagKit.AddAsync(Client, "Elsewhere"));

        var body = await BuildAsync(EventTypes.CLEANUP_READY, recordingId, webhook, data: new() { ["mode"] = "light", ["state"] = "ready" });

        body.ToJsonString().ShouldNotContain("Elsewhere");
    }

    [Test]
    public void Sample_ForSummaryReady_ShouldShowTwoMadeUpNames()
    {
        var body = JsonNode.Parse(Builder().Sample(EventTypes.SUMMARY_READY, includeText: false))!;

        body["summary"]!["tags"]!.AsArray().Select(t => t!.GetValue<string>()).ShouldBe(["Hiring", "Roadmap"]);
    }

    [Test]
    public async Task Build_WhenCleanupReady_ShouldMatchGoldenAndCarryModeAndState()
    {
        var (webhook, recordingId) = await SeededAsync("payload-cleanup");

        var body = await BuildAsync(EventTypes.CLEANUP_READY, recordingId, webhook, data: new() { ["mode"] = "polished", ["state"] = "partial" });

        ContractShape.AssertMatches(body, "webhooks/events/cleanup.ready.json");
        body.Select(p => p.Key).ShouldBe(["type", "id", "occurred_at", "webhook", "recording", "cleanup"]);
        body["cleanup"]!["mode"]!.GetValue<string>().ShouldBe("polished");
        body["cleanup"]!["state"]!.GetValue<string>().ShouldBe("partial");
    }

    [Test]
    public async Task Build_WhenSpeakersNamed_ShouldMatchGoldenAndNameTheActor()
    {
        var (webhook, recordingId) = await SeededAsync("payload-speakers");
        var speakerId = Guid.NewGuid();

        var body = await BuildAsync(
            EventTypes.SPEAKERS_NAMED, recordingId, webhook, actorId: webhook.OwnerId,
            data: new() { ["speaker_id"] = speakerId.ToString(), ["number"] = "2", ["name"] = "Sam" });

        ContractShape.AssertMatches(body, "webhooks/events/speakers.named.json");
        body["named_by"]!["id"]!.GetValue<string>().ShouldBe(webhook.OwnerId.ToString());
        body["speaker"]!["id"]!.GetValue<string>().ShouldBe(speakerId.ToString());
        body["speaker"]!["number"]!.GetValue<int>().ShouldBe(2);
        body["speaker"]!["name"]!.GetValue<string>().ShouldBe("Sam");
        body.ToJsonString().ShouldNotContain("fetch");
    }

    [Test]
    public async Task Test_WhenBuilt_ShouldSayTestIsTrue()
    {
        var webhook = await Kit.WebhookAsync(await Kit.SeedWebhookAsync(ADMIN_EMAIL));

        var json = Builder().Test(EventTypes.TRANSCRIPT_READY, webhook);

        json.ShouldNotContain('\n');
        var body = JsonNode.Parse(json)!;
        ContractShape.AssertMatches(body, "webhooks/events/webhook.test.json");
        body["test"]!.GetValue<bool>().ShouldBeTrue();
        body["type"]!.GetValue<string>().ShouldBe("transcript.ready");
        body["webhook"]!["id"]!.GetValue<string>().ShouldBe(webhook.Id);
        body["webhook"]!["scope"]!.GetValue<string>().ShouldBe("user");
    }

    [Test]
    public async Task Test_WhenUploaded_ShouldCarryAnAudioBlock()
    {
        var webhook = await Kit.WebhookAsync(await Kit.SeedWebhookAsync(ADMIN_EMAIL));

        var body = JsonNode.Parse(Builder().Test(EventTypes.RECORDING_UPLOADED, webhook))!.AsObject();

        body["test"]!.GetValue<bool>().ShouldBeTrue();
        body.Remove("test");
        ContractShape.AssertMatches(body, "webhooks/events/recording.uploaded.json");
    }

    [Test]
    public void Sample_WhenAsked_ShouldBePrettyAndMatchTheGolden()
    {
        var json = Builder().Sample(EventTypes.TRANSCRIPT_READY, includeText: false);

        json.ShouldContain('\n');
        ContractShape.AssertMatches(JsonNode.Parse(json), "webhooks/events/transcript.ready.json");
        var withText = JsonNode.Parse(Builder().Sample(EventTypes.TRANSCRIPT_READY, includeText: true))!;
        ContractShape.AssertMatches(withText, "webhooks/events/transcript.ready.text.json");
        ContractShape.AssertMatches(JsonNode.Parse(Builder().Sample(EventTypes.RECORDING_DELETED, includeText: false)), "webhooks/events/recording.deleted.json");
        foreach (var type in new[] { EventTypes.SUMMARY_READY, EventTypes.CLEANUP_READY, EventTypes.SPEAKERS_NAMED })
        {
            ContractShape.AssertMatches(JsonNode.Parse(Builder().Sample(type, includeText: false)), $"webhooks/events/{type}.json");
        }
    }

    private IPayloadBuilder Builder() => Factory.Services.CreateScope().ServiceProvider.GetRequiredService<IPayloadBuilder>();

    private async Task<(Webhook Webhook, Guid RecordingId)> SeededAsync(string externalId, bool includeText = false)
    {
        var webhook = await Kit.WebhookAsync(await Kit.SeedWebhookAsync(ADMIN_EMAIL, w => w.IncludeText = includeText));
        return (webhook, await CreateAsync(Client, NewRequest(externalId)));
    }

    private async Task<JsonObject> BuildAsync(string type, Guid recordingId, Webhook webhook, Guid? actorId = null, Dictionary<string, string>? data = null)
    {
        var e = new RecordingEvent(EventIds.New(Clock.GetUtcNow()), type, Clock.GetUtcNow(), recordingId, webhook.OwnerId, actorId, data ?? new Dictionary<string, string>());
        using var scope = Factory.Services.CreateScope();
        var json = await scope.ServiceProvider.GetRequiredService<IPayloadBuilder>().BuildAsync(e, webhook);
        return JsonNode.Parse(json)!.AsObject();
    }
}
