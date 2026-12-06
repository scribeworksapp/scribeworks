namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// The admin's endpoint form (W12). The key itself never leaves the server: only hasKey and the last 4 characters.
public sealed record EndpointView(string BaseUrl, string Model, int ContextTokens, int RequestTimeoutSeconds, bool HasKey, string? KeyHint, LockedByView LockedBy);
