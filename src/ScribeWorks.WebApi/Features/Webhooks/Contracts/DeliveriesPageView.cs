namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>GET /api/webhooks/{id}/deliveries (H4). Pages hold 25 rows, newest first; Next is the After value for the following page, or null on the last one.</summary>
public record DeliveriesPageView(
    WebhookHeadView Webhook,
    LogBannerView? Banner,
    DeliveryCountsView Counts,
    IReadOnlyList<string> Events,
    string RetentionLabel,
    IReadOnlyList<DeliveryRowView> Rows,
    string ShownLabel,
    string? Next);
