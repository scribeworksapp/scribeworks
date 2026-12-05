namespace ScribeWorks.WebApi.Features.Webhooks.Contracts;

/// <summary>The note above the delivery log (H4).</summary>
public record LogBannerView(
    string Title,
    string Text,
    bool CanRetryNow,
    bool CanTurnOn);
