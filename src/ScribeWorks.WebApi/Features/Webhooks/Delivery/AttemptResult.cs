namespace ScribeWorks.WebApi.Features.Webhooks.Delivery;

// What one try came to (contract H7). Error is a short phrase such as "timeout" or "connection refused".
public sealed record AttemptResult(bool Delivered, int? StatusCode, string? Error, int DurationMs);
