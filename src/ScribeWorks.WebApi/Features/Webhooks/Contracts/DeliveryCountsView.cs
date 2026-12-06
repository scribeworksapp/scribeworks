namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>The filter counts of the delivery log (H4).</summary>
public record DeliveryCountsView(
    int All,
    int Failed,
    int Retrying,
    int Skipped);
