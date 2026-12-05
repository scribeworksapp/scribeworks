namespace ScribeWorks.WebApi.Features.Webhooks.Data;

// One event sent (or skipped) for one webhook: the delivery log row. Rows older than 30 days are deleted for real.
public class WebhookDelivery
{
    public required string Id { get; set; }

    public required string WebhookId { get; set; }

    public required string EventId { get; set; }

    public required string EventType { get; set; }

    public Guid? RecordingId { get; set; }

    public required string RecordingTitle { get; set; }

    public required string OwnerName { get; set; }

    // The exact JSON sent. Null when skipped.
    public string? Body { get; set; }

    public DeliveryStatus Status { get; set; }

    public string? SkipReason { get; set; }

    public int Tries { get; set; }

    public DateTimeOffset? NextTryAt { get; set; }

    public bool IsTest { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public int? LastStatusCode { get; set; }

    public string? LastError { get; set; }

    public long? LastDurationMs { get; set; }

    public DateTimeOffset? LastTryAt { get; set; }
}
