namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>One webhook in the recording page's box (H5). DeliveriesUrl is null when the caller may not open that webhook.</summary>
public record RecordingWebhookRowView(
    string WebhookId,
    string Name,
    bool IsServer,
    string LastLabel,
    string? DeliveriesUrl);
