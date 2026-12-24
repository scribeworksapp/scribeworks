using ScribeWorks.WebApi.Features.Events;
using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// The made-up recording ("Weekly team sync") the settings screens and test events show. Nothing here touches the database,
// and its links are made up too: they don't open anything.
public static class PayloadSamples
{
    private const string SAMPLE_TEXT =
        "Okay, let's start with the roadmap for the new year.\nFirst item is the mobile release, which is on track for next week.\n…";

    private static readonly Guid OwnerId = Guid.Parse("0193c79e-2a11-7c05-8f31-4b7d9e6a1c22");

    private static readonly DateTimeOffset UploadedAt = new(2026, 12, 4, 10, 53, 9, TimeSpan.Zero);

    private static readonly DateTimeOffset DeletedAt = new(2026, 12, 4, 11, 20, 41, TimeSpan.Zero);

    // The sample for the settings screens: a personal webhook that doesn't exist.
    public static PayloadInput Sample(string type, bool includeText, string publicUrl)
        => Of(type, includeText, "wh_7Hc2Lq", WebhookScope.User, publicUrl, isTest: false);

    // A test event: the same recording, marked test, and the webhook's own id and scope.
    public static PayloadInput Test(string type, Webhook webhook, string publicUrl)
        => Of(type, webhook.IncludeText, webhook.Id, webhook.Scope, publicUrl, isTest: true);

    private static PayloadInput Of(string type, bool includeText, string webhookId, WebhookScope scope, string publicUrl, bool isTest)
    {
        var deleted = type == EventTypes.RECORDING_DELETED;
        var at = deleted ? DeletedAt : UploadedAt;
        return new PayloadInput(
            type,
            deleted ? "evt_01JEXK6M2R4T8V0YB" : "evt_01JEXK4T9W8K3N2QF",
            at,
            webhookId,
            scope,
            isTest ? TestRecording() : SampleRecording(),
            OwnerId,
            "Priya Raman",
            Guid.Parse("0193c7a1-8e02-7a4f-b6d3-1f5c7e9a2b44"),
            publicUrl,
            new FetchLink("CfDJ8Nq3x0wQ7vTzK1mA9yR2pLd", at.AddHours(24)),
            new FetchLink("CfDJ8Hk2v5sBt9nWq4cXeJ7uYo1", at.AddHours(24)),
            includeText ? SAMPLE_TEXT : null,
            OwnerId,
            "Priya Raman",
            isTest,
            SampleData(type),
            type == EventTypes.SUMMARY_READY ? ["Hiring", "Roadmap"] : null);
    }

    private static Dictionary<string, string> SampleData(string type) => type switch
    {
        EventTypes.CLEANUP_READY => new() { [CleanupReadyBody.MODE] = "light", [CleanupReadyBody.STATE] = "ready" },
        EventTypes.SUMMARY_READY => new() { [SummaryReadyBody.TEMPLATE] = "Meeting notes" },
        EventTypes.SPEAKERS_NAMED => new()
        {
            [SpeakersNamedBody.SPEAKER_ID] = "0193c7a1-b5c8-7d12-8a60-3e9f4c1d7b25",
            [SpeakersNamedBody.NUMBER] = "1",
            [SpeakersNamedBody.NAME] = "Priya Raman",
        },
        _ => [],
    };

    private static Recording SampleRecording() => new()
    {
        Id = Guid.Parse("0193c7a1-5d3e-7b21-9c44-6a1e0f2b8d10"),
        UserId = OwnerId,
        SourceKind = SourceKind.Mic,
        SourceName = "Phone mic",
        ExternalId = "sample",
        Title = "Weekly team sync",
        RecordedAt = new DateTimeOffset(2026, 12, 4, 10, 0, 0, TimeSpan.Zero),
        DurationMs = 2_832_000,
        Language = "en",
        Words = 6804,
        AudioContentType = "audio/mp4",
        AudioBytes = 22_650_880,
    };

    private static Recording TestRecording()
    {
        var recording = SampleRecording();
        recording.Id = Guid.Parse("0193c7a1-0000-7000-8000-000000000001");
        recording.Title = "Test recording";
        recording.DurationMs = 60_000;
        recording.Words = 120;
        return recording;
    }
}
