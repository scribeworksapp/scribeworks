using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Everything one event body is written from, so a real event, a sample and a test event share the same writers.
// Data is what the producer put on the event (the summary's template, the clean-up mode, the speaker's new label).
// Tags are the names on the recording when a summary.ready body is built (C10), and nothing for other events.
// Text set means "Include the text": the transcript carries it and no fetch link.
public sealed record PayloadInput(
    string Type,
    string EventId,
    DateTimeOffset OccurredAt,
    string WebhookId,
    WebhookScope Scope,
    Recording Recording,
    Guid OwnerId,
    string OwnerName,
    Guid TranscriptId,
    string PublicUrl,
    FetchLink TranscriptLink,
    FetchLink AudioLink,
    string? Text,
    Guid? DeletedById,
    string? DeletedByName,
    bool IsTest,
    IReadOnlyDictionary<string, string>? Data = null,
    IReadOnlyList<string>? Tags = null);
