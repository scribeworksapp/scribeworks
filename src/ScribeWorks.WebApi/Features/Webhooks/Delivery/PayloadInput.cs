using ScribeWorks.WebApi.Features.Recordings.Data;
using ScribeWorks.WebApi.Features.Webhooks.Data;

namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// Everything one event body is written from, so a real event, a sample and a test event share the same writers.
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
    bool IsTest);
