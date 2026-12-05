namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>One row of a webhooks list (H3). LastDeliveryLabel is null until the first delivery.</summary>
public record WebhookRowView(
    string Id,
    string Name,
    string UrlLabel,
    string EventsLabel,
    IReadOnlyList<string> Events,
    StatusView Status,
    string? LastDeliveryLabel);
