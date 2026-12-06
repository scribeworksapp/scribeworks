namespace ScribeWorks.WebApi.Features.SummarySettings.Contracts;

// For each endpoint field, the name of the environment variable that sets and locks it (D12, S20), or null when it is set here.
public sealed record LockedByView(string? BaseUrl, string? ApiKey, string? Model, string? ContextTokens, string? RequestTimeoutSeconds);
