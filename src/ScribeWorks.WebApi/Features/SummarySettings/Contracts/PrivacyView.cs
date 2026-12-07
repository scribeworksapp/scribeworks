namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// The "what leaves this server" note every person sees (W12, W13): the same sentence Settings › AI shows. IsSetUp is false until the Summary task has a model.
public sealed record PrivacyView(bool IsSetUp, string Note, string? AdminName);
