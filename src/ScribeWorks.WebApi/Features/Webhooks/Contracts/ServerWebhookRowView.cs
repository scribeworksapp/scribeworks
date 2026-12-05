namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>One row of the admin's server webhooks list (H3). Repeats the fields of WebhookRowView on purpose; it does not inherit.</summary>
public record ServerWebhookRowView(
    string Id,
    string Name,
    string UrlLabel,
    string EventsLabel,
    IReadOnlyList<string> Events,
    StatusView Status,
    string? LastDeliveryLabel,
    string ContentLabel);
