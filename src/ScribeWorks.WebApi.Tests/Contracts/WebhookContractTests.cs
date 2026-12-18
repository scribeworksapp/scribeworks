using System.Text.Json;
using System.Text.Json.Nodes;
using ScribeWorks.WebApi.Features.Webhooks.Contracts;

namespace ScribeWorks.WebApi.Tests.Contracts;

public class WebhookContractTests
{
    private static readonly string[] EnvelopeKeys = ["type", "id", "occurred_at", "webhook", "recording"];
    private static readonly string[] RecordingKeys = ["id", "title", "recorded_at", "duration_s", "source", "owner", "url"];
    private static readonly string[] LinkTranscriptKeys = ["id", "language", "words", "fetch_url", "fetch_expires_at"];
    private static readonly string[] TextTranscriptKeys = ["id", "language", "words", "format", "text"];
    private static readonly string[] AudioKeys = ["content_type", "bytes", "fetch_url", "fetch_expires_at"];

    [Test]
    public void WebhooksPage_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<WebhooksPageView>("webhooks/webhooks-page.json").ShouldNotBeNull();
    }

    [Test]
    public void WebhooksPageEmpty_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<WebhooksPageView>("webhooks/webhooks-page-empty.json").ShouldNotBeNull();
    }

    [Test]
    public void ServerWebhooksPage_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<ServerWebhooksPageView>("webhooks/server-webhooks-page.json").ShouldNotBeNull();
    }

    [Test]
    public void WebhookEdit_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<WebhookEditView>("webhooks/webhook-edit.json").ShouldNotBeNull();
    }

    [Test]
    public void WebhookEditNew_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<WebhookEditView>("webhooks/webhook-edit-new.json").ShouldNotBeNull();
    }

    [Test]
    public void WebhookInput_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<WebhookInputRequest>("webhooks/webhook-input.json").ShouldNotBeNull();
    }

    [Test]
    public void WebhookSecret_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<WebhookSecretView>("webhooks/webhook-secret.json").ShouldNotBeNull();
    }

    [Test]
    public void RotateRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<RotateSecretRequest>("webhooks/rotate-request.json").ShouldNotBeNull();
    }

    [Test]
    public void TestRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<TestEventRequest>("webhooks/test-request.json").ShouldNotBeNull();
    }

    [Test]
    public void TestResult_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<TestResultView>("webhooks/test-result.json").ShouldNotBeNull();
    }

    [Test]
    public void TestResultFailed_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<TestResultView>("webhooks/test-result-failed.json").ShouldNotBeNull();
    }

    [Test]
    public void Summary_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<WebhooksSummaryView>("webhooks/summary.json").ShouldNotBeNull();
    }

    [Test]
    public void DeliveriesPage_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<DeliveriesPageView>("webhooks/deliveries-page.json").ShouldNotBeNull();
    }

    [Test]
    public void DeliveriesPageEmpty_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<DeliveriesPageView>("webhooks/deliveries-page-empty.json").ShouldNotBeNull();
    }

    [Test]
    public void DeliveryDetail_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<DeliveryDetailView>("webhooks/delivery-detail.json").ShouldNotBeNull();
    }

    [Test]
    public void DeliveryDetailSkipped_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<DeliveryDetailView>("webhooks/delivery-detail-skipped.json").ShouldNotBeNull();
    }

    [Test]
    public void RecordingWebhooks_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<RecordingWebhooksView>("webhooks/recording-webhooks.json").ShouldNotBeNull();
    }

    [Test]
    public void SendRequest_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<SendToWebhooksRequest>("webhooks/send-request.json").ShouldNotBeNull();
    }

    [Test]
    public void Notices_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<NoticesView>("webhooks/notices.json").ShouldNotBeNull();
    }

    [Test]
    public void NoticesEmpty_WhenRoundTripped_ShouldMatchGolden()
    {
        RoundTrip<NoticesView>("webhooks/notices-empty.json").ShouldNotBeNull();
    }

    [TestCase("recording.uploaded.json", "recording.uploaded", false)]
    [TestCase("recording.uploaded.text.json", "recording.uploaded", false)]
    [TestCase("transcript.ready.json", "transcript.ready", false)]
    [TestCase("transcript.ready.text.json", "transcript.ready", false)]
    [TestCase("recording.deleted.json", "recording.deleted", false)]
    [TestCase("webhook.test.json", "transcript.ready", true)]
    public void EventPayload_WhenParsed_ShouldHaveTheEnvelope(string file, string type, bool isTest)
    {
        var body = Golden.Load("webhooks/events/" + file).AsObject();
        var isDeleted = type == "recording.deleted";
        var hasText = file.EndsWith(".text.json", StringComparison.Ordinal);

        body["type"]!.GetValue<string>().ShouldBe(type);
        body["id"]!.GetValue<string>().ShouldStartWith("evt_");
        body["occurred_at"]!.GetValue<string>().ShouldEndWith("Z");
        KeysOf(body["webhook"]).ShouldBe(["id", "scope"], ignoreOrder: true);
        body["webhook"]!["id"]!.GetValue<string>().ShouldStartWith("wh_");
        body["webhook"]!["scope"]!.GetValue<string>().ShouldBeOneOf("user", "server");
        body.ContainsKey("test").ShouldBe(isTest);
        if (isTest)
        {
            body["test"]!.GetValue<bool>().ShouldBeTrue();
        }

        if (isDeleted)
        {
            KeysOf(body).ShouldBe([.. EnvelopeKeys, "deleted_by"], ignoreOrder: true);
            KeysOf(body["recording"]).ShouldBe(["id", "title", "owner"], ignoreOrder: true);
            KeysOf(body["recording"]!["owner"]).ShouldBe(["id", "name"], ignoreOrder: true);
            KeysOf(body["deleted_by"]).ShouldBe(["id", "name"], ignoreOrder: true);
            return;
        }

        KeysOf(body["recording"]).ShouldBe(RecordingKeys, ignoreOrder: true);
        KeysOf(body["recording"]!["owner"]).ShouldBe(["id", "name"], ignoreOrder: true);
        KeysOf(body["transcript"]).ShouldBe(hasText ? TextTranscriptKeys : LinkTranscriptKeys, ignoreOrder: true);
        if (hasText)
        {
            body["transcript"]!["format"]!.GetValue<string>().ShouldBe("text");
        }

        var carriesAudio = type == "recording.uploaded";
        var expected = EnvelopeKeys.Append("transcript").Concat(carriesAudio ? ["audio"] : []).Concat(isTest ? ["test"] : []);
        KeysOf(body).ShouldBe(expected, ignoreOrder: true);
        if (carriesAudio)
        {
            body["audio"].ShouldBeOfType<JsonObject>();
            KeysOf(body["audio"]).ShouldBe(AudioKeys, ignoreOrder: true);
        }
    }

    [TestCase("summary.ready", "summary", new[] { "template", "tags" })]
    [TestCase("cleanup.ready", "cleanup", new[] { "mode", "state" })]
    [TestCase("speakers.named", "speaker", new[] { "id", "number", "name" })]
    public void LaterEventPayload_WhenParsed_ShouldHaveTheEnvelopeAndItsOwnBlock(string type, string block, string[] blockKeys)
    {
        var body = Golden.Load($"webhooks/events/{type}.json").AsObject();

        body["type"]!.GetValue<string>().ShouldBe(type);
        body["id"]!.GetValue<string>().ShouldStartWith("evt_");
        body["occurred_at"]!.GetValue<string>().ShouldEndWith("Z");
        KeysOf(body["webhook"]).ShouldBe(["id", "scope"], ignoreOrder: true);
        KeysOf(body["recording"]).ShouldBe(RecordingKeys, ignoreOrder: true);
        var expected = EnvelopeKeys.Append(block).Concat(type == "speakers.named" ? ["named_by"] : []);
        KeysOf(body).ShouldBe(expected, ignoreOrder: true);
        KeysOf(body[block]).ShouldBe(blockKeys, ignoreOrder: true);
        body.ToJsonString().ShouldNotContain("fetch");
    }

    [Test]
    public void FetchTranscript_WhenParsed_ShouldHaveItsKeysAndSegments()
    {
        var body = Golden.Load("webhooks/fetch-transcript.json").AsObject();

        KeysOf(body).ShouldBe(["id", "language", "words", "format", "text", "segments"], ignoreOrder: true);
        body["format"]!.GetValue<string>().ShouldBe("text");
        var segments = body["segments"]!.AsArray();
        segments.Count.ShouldBeGreaterThan(0);
        foreach (var segment in segments)
        {
            KeysOf(segment).ShouldBe(["start_ms", "end_ms", "text"], ignoreOrder: true);
        }
    }

    private static IEnumerable<string> KeysOf(JsonNode? node) => node!.AsObject().Select(pair => pair.Key).ToList();

    /// <summary>Deserialises the golden file into its record, serialises it back and asserts the shape; returns the result.</summary>
    private static JsonNode? RoundTrip<T>(string goldenPath)
        where T : class
    {
        var record = Golden.Load(goldenPath).Deserialize<T>(JsonSerializerOptions.Web);
        record.ShouldNotBeNull();
        var actual = JsonSerializer.SerializeToNode(record, JsonSerializerOptions.Web);
        ContractShape.AssertMatches(actual, goldenPath);
        return actual;
    }
}
