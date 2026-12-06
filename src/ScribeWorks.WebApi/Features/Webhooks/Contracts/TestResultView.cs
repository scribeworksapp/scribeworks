namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>Reply of POST /api/webhooks/{id}/test (H3).</summary>
public record TestResultView(
    bool Delivered,
    string StatusLabel,
    string? Hint,
    string DeliveryId);
