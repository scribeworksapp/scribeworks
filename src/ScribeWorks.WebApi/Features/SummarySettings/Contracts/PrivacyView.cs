namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// The "what leaves this server" note every person sees (W12, W13). Empty fields when summaries are not set up.
public sealed record PrivacyView(bool IsSetUp, string? Host, string? Url, string? Model, string? AdminName);
