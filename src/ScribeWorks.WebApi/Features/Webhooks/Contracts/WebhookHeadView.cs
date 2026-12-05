namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>The webhook a delivery log belongs to (H4).</summary>
public record WebhookHeadView(
    string Id,
    string Name,
    bool IsServer,
    StatusView Status,
    int DeliveriesCount);
