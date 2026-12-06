namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>GET /api/webhooks/{id}/deliveries/{deliveryId} and the reply of POST .../redeliver (H4). Body is null for a skipped delivery; RecordingUrl is null when the recording is gone.</summary>
public record DeliveryDetailView(
    string Id,
    WebhookHeadView Webhook,
    string Event,
    string RecordingTitle,
    string? RecordingUrl,
    string OwnerName,
    string RaisedLabel,
    string TriesLabel,
    StatusView Status,
    string Method,
    string Url,
    IReadOnlyList<HeaderView> RequestHeaders,
    string? Body,
    IReadOnlyList<TryRowView> Tries,
    bool CanRedeliver);
